import Dexie, { type EntityTable } from 'dexie';
import type { Item, Season, Occasion } from './types';

/** Raw bytes, because Safari can't store Blobs in private browsing. */
export interface Picture {
  type: string;
  bytes: ArrayBuffer;
}

export interface Photo {
  /** Same as the item id. */
  id: string;
  original: Picture;
  cutout: Picture;
}

export const pack = async (b: Blob): Promise<Picture> => ({ type: b.type, bytes: await b.arrayBuffer() });
export const unpack = (p: Picture) => new Blob([p.bytes], { type: p.type });

export interface Look {
  id: string;
  name: string;
  itemIds: string[];
  createdAt: string;
  updatedAt?: string;
}

/** The outfit chosen for one date. The id is the date, so each day has one plan. */
export interface DayPlan {
  id: string;
  itemIds: string[];
  note?: string;
  updatedAt?: string;
}

/** Marks a record as removed for good, so syncing can't bring it back. */
export interface Gone {
  id: string;
  at: string;
}

export interface SavedTrip {
  id: string;
  destination: string;
  start: string;
  days: number;
  season: Season;
  occasions: Occasion[];
  plan: { day: number; occasion: Occasion; itemIds: string[] }[];
  packed: string[];
  /** Things to bring that aren't in the wardrobe. */
  extras?: string[];
  updatedAt?: string;
}

export type StoredItem = Item & { sample?: string };

export const db = new Dexie('everworn') as Dexie & {
  items: EntityTable<StoredItem, 'id'>;
  photos: EntityTable<Photo, 'id'>;
  looks: EntityTable<Look, 'id'>;
  trips: EntityTable<SavedTrip, 'id'>;
  plans: EntityTable<DayPlan, 'id'>;
  gone: EntityTable<Gone, 'id'>;
  meta: EntityTable<{ key: string; value: unknown }, 'key'>;
};

db.version(1).stores({ items: 'id, category, createdAt', photos: 'id', looks: 'id, createdAt', trips: 'id, start', meta: 'key' });
db.version(2).stores({ plans: 'id', gone: 'id' }).upgrade(async (tx) => {
  const at = new Date().toISOString();
  for (const t of ['items', 'looks', 'trips']) await tx.table(t).toCollection().modify((r) => { r.updatedAt ??= at; });
});

export const RECORDS = ['items', 'looks', 'trips', 'plans'] as const;
export type RecordTable = (typeof RECORDS)[number];

/** The current time, or just after `old` when this device's clock is behind it. */
export const stamp = (old?: string) => {
  const now = Date.now();
  const last = old ? Date.parse(old) : 0;
  return new Date(last >= now ? last + 1 : now).toISOString();
};

const listeners = new Set<() => void>();
/** Runs after the person changes something, but not when a sync writes. */
export const onLocalChange = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const changed = () => queueMicrotask(() => listeners.forEach((l) => l()));

for (const name of RECORDS) {
  const table = db.table(name);
  // Records that already carry a new time come from a sync or a restore and keep it.
  table.hook('creating', (_id, record) => {
    if (record.updatedAt) return;
    record.updatedAt = stamp();
    changed();
  });
  table.hook('updating', (changes, _id, record) => {
    if ('updatedAt' in changes) return;
    changed();
    return { updatedAt: stamp(record.updatedAt) };
  });
}

/** Deletes records for good and remembers that they're gone. */
export async function removeForGood(table: RecordTable, ids: string[]) {
  const at = new Date().toISOString();
  await db.transaction('rw', [db.table(table), db.photos, db.gone], async () => {
    const old = await db.table(table).bulkGet(ids);
    await db.table(table).bulkDelete(ids);
    if (table === 'items') await db.photos.bulkDelete(ids);
    await db.gone.bulkPut(ids.map((id, n) => ({ id, at: old[n]?.updatedAt > at ? stamp(old[n].updatedAt) : at })));
  });
  changed();
}

export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
