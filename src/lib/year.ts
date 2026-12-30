import { colourName } from './colour';
import type { Item } from './types';
import { costPerWear } from './wardrobe';

export interface Year<T extends Item = Item> {
  year: string;
  days: number;
  wears: number;
  top: { item: T; wears: number }[];
  colour?: { name: string; hex: string; share: number };
  pair?: { items: [T, T]; days: number };
  month?: { index: number; days: number };
  value?: { item: T; cost: number };
  /** Pieces owned during the year that were never worn in it. */
  rested: T[];
  used: number;
  owned: number;
}

const MAIN = ['top', 'bottom', 'dress', 'outerwear'];
const largest = <K>(m: Map<K, number>) =>
  [...m].reduce<[K, number] | undefined>((a, b) => (!a || b[1] > a[1] ? b : a), undefined);

export function yearOf<T extends Item>(items: T[], year: string): Year<T> | undefined {
  const list = items.map((item) => ({ item, dates: [...new Set(item.worn.filter((d) => d.startsWith(`${year}-`)))] }));
  const worn = list
    .filter((l) => l.dates.length)
    .sort((a, b) => b.dates.length - a.dates.length || a.item.id.localeCompare(b.item.id));
  if (!worn.length) return;

  const byDay = new Map<string, T[]>();
  worn.forEach(({ item, dates }) => dates.forEach((d) => byDay.set(d, [...(byDay.get(d) ?? []), item])));

  const count = <K>(m: Map<K, number>, k: K, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  const colours = new Map<string, number>();
  const clothes = worn.filter((w) => MAIN.includes(w.item.category));
  clothes.forEach(({ item, dates }) => count(colours, colourName(item.colour), dates.length));
  const months = new Map<number, number>();
  const pairs = new Map<string, number>();
  for (const [day, pieces] of byDay) {
    count(months, Number(day.slice(5, 7)) - 1);
    const main = pieces.filter((i) => MAIN.includes(i.category)).sort((a, b) => a.id.localeCompare(b.id));
    main.forEach((a, n) =>
      main.slice(n + 1).forEach((b) => a.category !== b.category && count(pairs, `${a.id}\n${b.id}`)),
    );
  }

  const wears = worn.reduce((s, w) => s + w.dates.length, 0);
  const colour = largest(colours);
  const pair = largest(pairs);
  const month = largest(months);
  const find = (id: string) => worn.find((w) => w.item.id === id)!.item;
  const value = worn
    .map((w) => w.item)
    .filter((i) => i.price)
    .sort((a, b) => costPerWear(a)! - costPerWear(b)!)[0];
  const owned = list.filter((l) => l.dates.length || l.item.createdAt.slice(0, 4) <= year);
  return {
    year,
    wears,
    days: byDay.size,
    top: worn.slice(0, 5).map((w) => ({ item: w.item, wears: w.dates.length })),
    ...(colour && {
      colour: {
        name: colour[0],
        hex: clothes.find((c) => colourName(c.item.colour) === colour[0])!.item.colour,
        share: colour[1] / clothes.reduce((s, c) => s + c.dates.length, 0),
      },
    }),
    ...(pair && pair[1] > 1 && { pair: { items: pair[0].split('\n').map(find) as [T, T], days: pair[1] } }),
    ...(month && { month: { index: month[0], days: month[1] } }),
    ...(value && { value: { item: value, cost: costPerWear(value)! } }),
    rested: owned.filter((l) => !l.dates.length).map((l) => l.item),
    used: worn.length,
    owned: owned.length,
  };
}

/** The year to sum up: this one, or last year during January while this one has barely begun. */
export const reviewYear = (today: string) => String(Number(today.slice(0, 4)) - (today.slice(5, 7) === '01' ? 1 : 0));
