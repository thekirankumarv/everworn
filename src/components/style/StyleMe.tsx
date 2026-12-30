'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarPlus, Shuffle, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import AskAi from '@/components/ai/AskAi';
import LookTabs from '@/components/look/LookTabs';
import WeekStrip, { dayName } from '@/components/week/WeekStrip';
import { outfitPrompt, parseOutfits } from '@/lib/ai';
import { readBrief, seasonNow, type Brief } from '@/lib/brief';
import { nextDays } from '@/lib/calendar';
import { db, removeForGood, today } from '@/lib/db';
import { markWorn, useImages, useItems } from '@/lib/hooks';
import { outfits, planWeek } from '@/lib/stylist';
import { OCCASIONS, SEASONS, type Occasion, type Season } from '@/lib/types';
import { dressFor, useWeather } from '@/lib/weather';
import LookCard from './LookCard';
import s from './StyleMe.module.css';

const PAGE = 3;

function Stylist() {
  const router = useRouter();
  const aroundId = useSearchParams().get('with') ?? undefined;
  const items = useItems();
  const images = useImages(items);
  const { days: forecast } = useWeather();
  const plans = useLiveQuery(() => db.plans.toArray(), []);

  const [dates] = useState(() => nextDays(today(), 7));
  const [day, setDay] = useState(dates[0]);
  const [chosenOccasion, setOccasion] = useState<Occasion>();
  const [chosen, setChosen] = useState<{ season: Season; date: string }>();
  const [said, setSaid] = useState('');
  const [round, setRound] = useState(0);
  const [aiLooks, setAiLooks] = useState<{ itemIds: string[]; why?: string }[]>();
  const [filled, setFilled] = useState<string[]>();

  const around = items?.find((i) => i.id === aroundId);
  const occasion = chosenOccasion ?? (around && !around.occasions.includes('dinner') ? around.occasions[0] : 'dinner');
  const planned = useMemo(() => new Set(plans?.map((p) => p.id)), [plans]);
  const isToday = day === dates[0];

  const briefs = useMemo(() => {
    const weather = new Map(forecast.map((d) => [d.date, dressFor(d)]));
    return dates.map((date) => {
      const month = Number(date.slice(5, 7)) - 1;
      // A season picked by hand overrules the forecast for that day only.
      const byHand = chosen && { season: chosen.season };
      const conditions = (chosen?.date === date ? byHand : (weather.get(date) ?? byHand)) ?? {
        season: seasonNow(month),
      };
      return { date, occasion, around: around?.id, ...conditions };
    });
  }, [dates, forecast, occasion, chosen, around?.id]);
  const brief: Brief = briefs[dates.indexOf(day)];

  const ownLooks = useMemo(() => (items ? outfits(items, brief, 60) : []), [items, brief]);
  const pages = Math.max(1, Math.ceil(ownLooks.length / PAGE));
  const first = (round % pages) * PAGE;
  const looks: { itemIds: string[]; why?: string }[] = aiLooks ?? ownLooks.slice(first, first + PAGE);

  const reset = () => {
    setRound(0);
    setAiLooks(undefined);
    setFilled(undefined);
  };
  const describe = (text: string) => {
    setSaid(text);
    const heard = readBrief(text);
    if (heard.occasion) setOccasion(heard.occasion);
    if (heard.season) setChosen({ season: heard.season, date: day });
    if (heard.occasion || heard.season) reset();
  };
  const readReply = (reply: string) => {
    const found = items ? parseOutfits(reply, items) : [];
    if (!found.length) return 'That reply has no complete look made from your pieces. Try again.';
    reset();
    setAiLooks(found);
  };

  const use = async (itemIds: string[]) => {
    if (isToday) await markWorn(itemIds, day);
    else await db.plans.put({ id: day, itemIds });
  };
  const save = async (itemIds: string[]) => {
    const name = `${occasion.charAt(0).toUpperCase()}${occasion.slice(1)} look`;
    await db.looks.add({ id: crypto.randomUUID(), name, itemIds, createdAt: new Date().toISOString() });
  };
  const fillWeek = async () => {
    if (!items) return;
    const free = briefs.filter((b) => !planned.has(b.date)).map((b) => ({ ...b, around: undefined }));
    const week = planWeek(items, free);
    await db.plans.bulkPut(week.map(({ date, itemIds }) => ({ id: date, itemIds })));
    setFilled(week.map((d) => d.date));
  };
  const undoWeek = async () => {
    await removeForGood('plans', filled ?? []);
    setFilled(undefined);
  };

  return (
    <div className="page">
      <LookTabs />
      <header className={s.head}>
        <h1>{around ? `Looks with your ${around.name}` : 'Where are you going?'}</h1>
        {around ? (
          <button className="chip" onClick={() => router.replace('/style')}>
            <X size={16} aria-hidden /> Use everything
          </button>
        ) : (
          <p>Every look uses only what you own and what’s clean.</p>
        )}
      </header>

      <div className={s.brief}>
        <WeekStrip
          dates={dates}
          day={day}
          planned={planned}
          onDay={(date) => {
            setDay(date);
            reset();
          }}
        />
        <div className={s.tags}>
          <label className={s.say}>
            <span className="sr">Describe the occasion</span>
            <input value={said} onChange={(e) => describe(e.target.value)} placeholder="Rainy dinner with friends" />
          </label>
          <div className="chips" role="group" aria-label="Occasion">
            {OCCASIONS.map((o) => (
              <button
                key={o}
                className={`chip ${s.word}`}
                aria-pressed={o === occasion}
                onClick={() => {
                  setOccasion(o);
                  reset();
                }}
              >
                {o}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Season">
            {SEASONS.map((o) => (
              <button
                key={o}
                className={`chip ${s.word}`}
                aria-pressed={o === brief.season}
                onClick={() => {
                  setChosen(chosen?.date === day && chosen.season === o ? undefined : { season: o, date: day });
                  reset();
                }}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
        {items && (
          <AskAi label="Style me with AI" prompt={() => outfitPrompt(items, { ...brief, said })} onReply={readReply} />
        )}
        {aiLooks && (
          <p className={s.source}>
            These looks come from AI. <button onClick={reset}>Show Everworn’s own looks</button>
          </p>
        )}
      </div>

      {items && !looks.length && (
        <div className={s.none}>
          <h2>No full look for this yet</h2>
          <p>
            A look needs a top and bottoms, or a dress, tagged “{occasion}” and “{brief.season}”, and out of the
            laundry.
          </p>
          <Link className="button" href="/add">
            Add a piece
          </Link>
        </div>
      )}

      {items && (
        <ol className={s.looks}>
          {looks.map((look, n) => (
            <LookCard
              key={`${day}${occasion}${brief.season}${brief.layer}${round}${n}${look.itemIds}`}
              {...look}
              items={items}
              images={images}
              brief={brief}
              action={isToday ? 'Wear this today' : `Plan for ${dayName(day)}`}
              actionDone={isToday ? 'Marked as worn today' : `Planned for ${dayName(day)}`}
              onUse={use}
              onSave={save}
            />
          ))}
        </ol>
      )}

      {looks.length > 0 && (
        <div className={s.more}>
          {!aiLooks && pages > 1 && (
            <button className="button" onClick={() => setRound(round + 1)}>
              <Shuffle size={18} aria-hidden /> Show me others
            </button>
          )}
          {filled ? (
            <p role="status" className={s.source}>
              {filled.length
                ? `Planned ${filled.length} ${filled.length === 1 ? 'day' : 'days'}. `
                : 'Every day already has a plan. '}
              <Link href="/calendar">Open the calendar</Link>
              {filled.length > 0 && <button onClick={undoWeek}>Undo</button>}
            </p>
          ) : (
            <button className="button plain" onClick={fillWeek}>
              <CalendarPlus size={18} aria-hidden /> Fill my week with {occasion} looks
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function StyleMe() {
  return (
    <Suspense>
      <Stylist />
    </Suspense>
  );
}
