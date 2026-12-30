import { motion } from 'motion/react';
import { isNeutral, toLch } from '@/lib/colour';
import type { StoredItem } from '@/lib/db';
import type { Year } from '@/lib/year';
import { EASE } from './ease';
import s from './Year.module.css';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const monthName = (n: number) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, n, 1)));

/** Stand in for black, white and grey pieces, which would leave a scene without colour. */
const ACCENTS = ['#d98a4e', '#c9566b', '#5f8fd0', '#4f9f8c', '#8b74cf'];

export interface Scene {
  id: string;
  colour: string;
  dark?: boolean;
  body: React.ReactNode;
}

export function scenes(y: Year<StoredItem>, images: Map<string, string>): Scene[] {
  const Pic = ({
    item,
    className,
    n = 0,
    tilt = 0,
  }: {
    item: StoredItem;
    className?: string;
    n?: number;
    tilt?: number;
  }) => (
    <motion.img
      className={className}
      src={images.get(item.id)}
      alt={item.name}
      draggable={false}
      initial={{ opacity: 0, y: 90, rotate: tilt * 3 }}
      animate={{ opacity: 1, y: 0, rotate: tilt }}
      transition={{ duration: 0.9, delay: 0.12 + n * 0.09, ease: EASE }}
    />
  );
  const [star, ...rest] = y.top;
  const list: (Scene | false | undefined)[] = [
    {
      id: 'open',
      colour: '#2c3192',
      dark: true,
      body: (
        <>
          <div className={s.fan}>
            {y.top.map((t, n) => (
              <Pic key={t.item.id} item={t.item} n={n} tilt={(n - (y.top.length - 1) / 2) * 7} />
            ))}
          </div>
          <h1 className={s.huge}>{y.year}</h1>
          <p>
            You got dressed on {y.days} {y.days === 1 ? 'day' : 'days'} and wore your pieces {y.wears} times.
            {y.month && ` ${monthName(y.month.index)} was your busiest month.`}
          </p>
        </>
      ),
    },
    {
      id: 'star',
      colour: star.item.colour,
      body: (
        <>
          <b className={s.count} aria-hidden>
            {star.wears}
          </b>
          <Pic item={star.item} className={s.hero} />
          <h2>{star.item.name}</h2>
          <p>
            Your most worn piece, {star.wears} {star.wears === 1 ? 'time' : 'times'}.
          </p>
        </>
      ),
    },
    rest.length > 1 && {
      id: 'rest',
      colour: rest[0].item.colour,
      body: (
        <>
          <ol className={s.rank}>
            {rest.map((t, n) => (
              <li key={t.item.id}>
                <Pic item={t.item} n={n} />
                <span>{t.item.name}</span>
                <b>{t.wears}</b>
              </li>
            ))}
          </ol>
          <h2>Never far behind</h2>
        </>
      ),
    },
    y.colour && {
      id: 'colour',
      colour: y.colour.hex,
      body: (
        <>
          <motion.i
            className={s.swatch}
            style={{ background: y.colour.hex }}
            initial={{ clipPath: 'circle(0% at 50% 50%)' }}
            animate={{ clipPath: 'circle(50% at 50% 50%)' }}
            transition={{ duration: 1, ease: EASE }}
          />
          <h2 className={s.huge}>{y.colour.name}</h2>
          <p>Your colour of the year, {Math.round(y.colour.share * 100)}% of everything you put on.</p>
        </>
      ),
    },
    y.pair && {
      id: 'pair',
      colour: y.pair.items[1].colour,
      body: (
        <>
          <div className={s.duo}>
            {y.pair.items.map((i, n) => (
              <Pic key={i.id} item={i} n={n} tilt={n ? 5 : -5} />
            ))}
          </div>
          <h2>Inseparable</h2>
          <p>
            {y.pair.items[0].name} and {y.pair.items[1].name} went out together {y.pair.days} times.
          </p>
        </>
      ),
    },
    y.value && {
      id: 'value',
      colour: y.value.item.colour,
      body: (
        <>
          <Pic item={y.value.item} className={s.hero} />
          <h2 className={s.huge}>{rupees.format(y.value.cost)}</h2>
          <p>That’s what each wear of your {y.value.item.name} has cost so far. Nothing you own is better value.</p>
        </>
      ),
    },
    y.rested.length > 0 && {
      id: 'rested',
      colour: y.rested[0].colour,
      body: (
        <>
          <div className={s.fan}>
            {y.rested.slice(0, 5).map((i, n, all) => (
              <Pic key={i.id} item={i} n={n} tilt={(n - (all.length - 1) / 2) * 7} />
            ))}
          </div>
          <h2>Still waiting</h2>
          <p>
            {y.rested.length === 1
              ? `${y.rested[0].name} stayed home all year.`
              : `${y.rested.length} pieces stayed home all year.`}{' '}
            Give {y.rested.length === 1 ? 'it' : 'them'} a day out.
          </p>
        </>
      ),
    },
  ];
  return list
    .filter((x): x is Scene => !!x)
    .map((x, n) => (isNeutral(toLch(x.colour)) ? { ...x, colour: ACCENTS[n % ACCENTS.length] } : x));
}
