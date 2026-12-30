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

export const emptyWardrobe = (): Wardrobe => ({
  app: 'everworn',
  version: 1,
  items: [],
  looks: [],
  trips: [],
  plans: [],
  gone: [],
});

const KEEP_GONE_MS = 365 * 86_400_000;
const time = (record: { updatedAt?: string }) => record.updatedAt ?? '';
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);

/** Equal times with different content must settle the same way on every device. */
function isNewer(a: { updatedAt?: string }, b: { updatedAt?: string }) {
  if (time(a) !== time(b)) return time(a) > time(b);
  return JSON.stringify(a) > JSON.stringify(b);
}

function newest<T extends { id: string; updatedAt?: string }>(a: T[], b: T[], gone: Map<string, string>) {
  const all = new Map(a.map((record) => [record.id, record]));
  for (const record of b) {
    const mine = all.get(record.id);
    if (!mine || isNewer(record, mine)) all.set(record.id, record);
  }
  return [...all.values()].filter((record) => !gone.has(record.id) || time(record) > gone.get(record.id)!).sort(byId);
}

/** Combines two copies record by record. The newest change wins, and the order of the two copies doesn't matter. */
export function merge(a: Wardrobe, b: Wardrobe, now = Date.now()): Wardrobe {
  const gone = new Map<string, string>();
  for (const { id, at } of [...a.gone, ...b.gone]) {
    if (at > (gone.get(id) ?? '')) gone.set(id, at);
  }
  const items = newest(a.items, b.items, gone);
  const looks = newest(a.looks, b.looks, gone);
  const trips = newest(a.trips, b.trips, gone);
  const plans = newest(a.plans, b.plans, gone);
  const alive = new Set([items, looks, trips, plans].flat().map((record) => record.id));
  return {
    app: 'everworn',
    version: 1,
    items,
    looks,
    trips,
    plans,
    gone: [...gone]
      .filter(([id, at]) => !alive.has(id) && now - Date.parse(at) < KEEP_GONE_MS)
      .map(([id, at]) => ({ id, at }))
      .sort(byId),
  };
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

export const validItem = (item: Partial<StoredItem> | null) =>
  typeof item?.id === 'string' &&
  typeof item.name === 'string' &&
  CATEGORIES.includes(item.category!) &&
  /^#[0-9a-f]{6}$/i.test(item.colour ?? '') &&
  [item.worn, item.seasons, item.occasions].every(isStrings);

function isWardrobe(data: Partial<Wardrobe> | null): data is Wardrobe {
  if (data?.app !== 'everworn' || data.version !== 1) return false;
  const { items, looks, trips, plans, gone } = data;
  const isRecords = (list: unknown) => Array.isArray(list) && list.every((record) => typeof record?.id === 'string');
  if (![items, looks, trips, plans, gone].every(isRecords)) return false;
  return (
    items!.every(validItem) &&
    [...looks!, ...plans!].every((record) => isStrings(record.itemIds)) &&
    trips!.every((trip) => Array.isArray(trip.plan) && isStrings(trip.packed))
  );
}

/** Reads wardrobe.json. Throws rather than returning half a wardrobe, because the result is written back. */
export function readWardrobe(text: string): Wardrobe {
  let data: Partial<Wardrobe> | null = null;
  try {
    data = JSON.parse(text);
  } catch {}
  if (!isWardrobe(data)) throw new Error('The wardrobe file in your Drive can’t be read, so nothing was changed.');
  return data;
}
