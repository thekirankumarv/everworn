import type { DayPlan, Gone, Look, SavedTrip, StoredItem } from './db';
import { CATEGORIES } from './types';

/** Everything except the pictures, as stored in wardrobe.json. */
export interface Wardrobe {
  app: 'everworn';
  version: 1;
  items: StoredItem[];
  looks: Look[];
  trips: SavedTrip[];
  plans: DayPlan[];
  gone: Gone[];
}

export const emptyWardrobe = (): Wardrobe => ({ app: 'everworn', version: 1, items: [], looks: [], trips: [], plans: [], gone: [] });

const KEEP_GONE_MS = 365 * 86_400_000;
const time = (r: { updatedAt?: string }) => r.updatedAt ?? '';

function newest<T extends { id: string; updatedAt?: string }>(a: T[], b: T[], gone: Map<string, string>) {
  const all = new Map(a.map((r) => [r.id, r]));
  for (const r of b) {
    const mine = all.get(r.id);
    // Equal times with different content must settle the same way on every device.
    if (!mine || time(r) > time(mine) || (time(r) === time(mine) && JSON.stringify(r) > JSON.stringify(mine))) all.set(r.id, r);
  }
  return [...all.values()].filter((r) => !gone.has(r.id) || time(r) > gone.get(r.id)!).sort((x, y) => (x.id < y.id ? -1 : 1));
}

/** Combines two copies record by record. The newest change wins, and the order of the two copies doesn't matter. */
export function merge(a: Wardrobe, b: Wardrobe, now = Date.now()): Wardrobe {
  const gone = new Map<string, string>();
  for (const g of [...a.gone, ...b.gone]) if (g.at > (gone.get(g.id) ?? '')) gone.set(g.id, g.at);
  const items = newest(a.items, b.items, gone);
  const looks = newest(a.looks, b.looks, gone);
  const trips = newest(a.trips, b.trips, gone);
  const plans = newest(a.plans, b.plans, gone);
  const alive = new Set([items, looks, trips, plans].flat().map((r) => r.id));
  return {
    app: 'everworn', version: 1, items, looks, trips, plans,
    gone: [...gone].filter(([id, at]) => !alive.has(id) && now - Date.parse(at) < KEEP_GONE_MS).map(([id, at]) => ({ id, at })).sort((x, y) => (x.id < y.id ? -1 : 1)),
  };
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const validItem = (i: Partial<StoredItem> | null) =>
  typeof i?.id === 'string' && typeof i.name === 'string' && CATEGORIES.includes(i.category!) && /^#[0-9a-f]{6}$/i.test(i.colour ?? '') && [i.worn, i.seasons, i.occasions].every(strings);

/** Reads wardrobe.json. Throws rather than returning half a wardrobe, because the result is written back. */
export function readWardrobe(text: string): Wardrobe {
  let w: Partial<Wardrobe> | null = null;
  try {
    w = JSON.parse(text);
  } catch {}
  const lists = [w?.items, w?.looks, w?.trips, w?.plans, w?.gone];
  if (w?.app !== 'everworn' || w.version !== 1 || !lists.every((l) => Array.isArray(l) && l.every((r) => typeof r?.id === 'string')) || !w.items!.every(validItem) || ![...w.looks!, ...w.plans!].every((l) => strings(l.itemIds)) || !w.trips!.every((t) => Array.isArray(t.plan) && strings(t.packed)))
    throw new Error('The wardrobe file in your Drive can’t be read, so nothing was changed.');
  return w as Wardrobe;
}
