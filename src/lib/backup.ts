import { db, pack, stamp, unpack, type DayPlan, type Look, type SavedTrip, type StoredItem } from './db';
import { validItem } from './merge';

interface Backup {
  app: 'everworn';
  version: 1;
  items: StoredItem[];
  looks: Look[];
  trips: SavedTrip[];
  /** Missing in backups made before the calendar existed. */
  plans?: DayPlan[];
  photos: { id: string; original: string; cutout: string }[];
}

const fromDataUrl = async (u: string) => pack(await (await fetch(u)).blob());

const toDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

export async function exportBackup(): Promise<Blob> {
  const [items, looks, trips, plans, photos] = await Promise.all([db.items.toArray(), db.looks.toArray(), db.trips.toArray(), db.plans.toArray(), db.photos.toArray()]);
  const data: Backup = {
    app: 'everworn', version: 1, items, looks, trips, plans,
    photos: await Promise.all(photos.map(async (p) => ({ id: p.id, original: await toDataUrl(unpack(p.original)), cutout: await toDataUrl(unpack(p.cutout)) }))),
  };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function readBackup(text: string): Backup {
  let b: Partial<Backup>;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t an Everworn backup.');
  }
  const valid =
    b?.app === 'everworn' && b.version === 1 && [b.items, b.photos, b.trips, b.looks, b.plans ?? []].every(Array.isArray) &&
    b.items!.every(validItem) &&
    b.photos!.every((p) => typeof p?.id === 'string' && IMAGE.test(p.original) && IMAGE.test(p.cutout));
  if (!valid) throw new Error('That file isn’t an Everworn backup, or it’s damaged.');
  return b as Backup;
}

/** Adds everything in the backup; pieces with the same id are replaced. */
export async function importBackup(b: Backup) {
  const photos = await Promise.all(b.photos.map(async (p) => ({ id: p.id, original: await fromDataUrl(p.original), cutout: await fromDataUrl(p.cutout) })));
  // Restored records count as the latest change, so a sync keeps them.
  const fresh = <T extends object>(list: T[]) => list.map((r) => ({ ...r, updatedAt: stamp() }));
  await db.transaction('rw', [db.items, db.photos, db.looks, db.trips, db.plans, db.meta], async () => {
    await db.items.bulkPut(fresh(b.items));
    await db.photos.bulkPut(photos);
    await db.looks.bulkPut(fresh(b.looks));
    await db.trips.bulkPut(fresh(b.trips));
    await db.plans.bulkPut(fresh(b.plans ?? []));
    await db.meta.put({ key: 'seeded', value: true });
  });
  return b.items.length;
}
