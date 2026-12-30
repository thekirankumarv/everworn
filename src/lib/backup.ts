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

const fromDataUrl = async (url: string) => pack(await (await fetch(url)).blob());

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function exportBackup(): Promise<Blob> {
  const [items, looks, trips, plans, photos] = await Promise.all([
    db.items.toArray(),
    db.looks.toArray(),
    db.trips.toArray(),
    db.plans.toArray(),
    db.photos.toArray(),
  ]);
  const data: Backup = {
    app: 'everworn',
    version: 1,
    items,
    looks,
    trips,
    plans,
    photos: await Promise.all(
      photos.map(async (p) => ({
        id: p.id,
        original: await toDataUrl(unpack(p.original)),
        cutout: await toDataUrl(unpack(p.cutout)),
      })),
    ),
  };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function readBackup(text: string): Backup {
  let data: Partial<Backup> | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t an Everworn backup.');
  }
  const valid =
    data?.app === 'everworn' &&
    data.version === 1 &&
    [data.items, data.photos, data.trips, data.looks, data.plans ?? []].every(Array.isArray) &&
    data.items!.every(validItem) &&
    data.photos!.every((p) => typeof p?.id === 'string' && IMAGE.test(p.original) && IMAGE.test(p.cutout));
  if (!valid) throw new Error('That file isn’t an Everworn backup, or it’s damaged.');
  return data as Backup;
}

/** Adds everything in the backup. Pieces with the same id are replaced. */
export async function importBackup(backup: Backup) {
  const photos = await Promise.all(
    backup.photos.map(async (p) => ({
      id: p.id,
      original: await fromDataUrl(p.original),
      cutout: await fromDataUrl(p.cutout),
    })),
  );
  // Restored records count as the latest change, so a sync keeps them.
  const fresh = <T extends object>(list: T[]) => list.map((record) => ({ ...record, updatedAt: stamp() }));
  await db.transaction('rw', [db.items, db.photos, db.looks, db.trips, db.plans, db.meta], async () => {
    await db.items.bulkPut(fresh(backup.items));
    await db.photos.bulkPut(photos);
    await db.looks.bulkPut(fresh(backup.looks));
    await db.trips.bulkPut(fresh(backup.trips));
    await db.plans.bulkPut(fresh(backup.plans ?? []));
    await db.meta.put({ key: 'seeded', value: true });
  });
  return backup.items.length;
}
