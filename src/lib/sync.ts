import { db, pack, RECORDS, unpack } from './db';
import type { PhotoKind, Remote } from './drive';
import { emptyWardrobe, merge, type Wardrobe } from './merge';
import { clearSamples } from './samples';

const MAX_ATTEMPTS = 5;
const PARALLEL = 4;
const TABLES = [db.items, db.looks, db.trips, db.plans, db.gone];
const PHOTO_KINDS: PhotoKind[] = ['cutout', 'original'];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const countOwnPieces = () => db.items.filter((item) => !item.sample).count();

/** This device's wardrobe. Sample pieces stay out of Drive. */
async function local(): Promise<Wardrobe> {
  const [items, looks, trips, plans, gone] = await Promise.all([
    db.items.toArray(),
    db.looks.toArray(),
    db.trips.toArray(),
    db.plans.toArray(),
    db.gone.toArray(),
  ]);
  return merge(
    { app: 'everworn', version: 1, items: items.filter((i) => !i.sample), looks, trips, plans, gone },
    emptyWardrobe(),
  );
}

/** Brings Drive's records into this device, keeping anything edited while the sync was running. */
const apply = (incoming: Wardrobe) =>
  db.transaction('rw', TABLES, async () => {
    const mine = await local();
    const next = merge(mine, incoming);
    for (const name of RECORDS) {
      const before = new Map<string, unknown>(mine[name].map((record) => [record.id, record]));
      const kept = new Set(next[name].map((record) => record.id));
      await db.table(name).bulkPut(next[name].filter((record) => !same(before.get(record.id), record)));
      await db.table(name).bulkDelete([...before.keys()].filter((id) => !kept.has(id)));
    }
    await db.gone.clear();
    await db.gone.bulkPut(next.gone);
    return next;
  });

async function inParallel<T>(jobs: T[], work: (job: T) => Promise<void>) {
  const queue = [...jobs];
  const runner = async () => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) await work(job);
  };
  await Promise.all(Array.from({ length: PARALLEL }, runner));
}

/** One full round: merge the records, then move whichever pictures are missing on either side. */
export async function syncOnce(remote: Remote, onProgress: (done: number, total: number) => void = () => {}) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const there = await remote.read();
    if (there?.wardrobe.items.length && !(await countOwnPieces())) await clearSamples();
    const all = await apply(there?.wardrobe ?? emptyWardrobe());

    const files = await remote.photos();
    const ids = new Set(all.items.map((item) => item.id));
    const held = new Set(await db.photos.toCollection().primaryKeys());
    const uploads = [...held]
      .filter((id) => ids.has(id))
      .flatMap((id) => PHOTO_KINDS.filter((kind) => !files.get(id)?.[kind]).map((kind) => ({ id, kind })));
    const downloads = all.items.filter((item) => !held.has(item.id) && files.get(item.id)?.cutout);

    const total = uploads.length + downloads.length;
    let done = 0;
    const step = () => onProgress(++done, total);
    if (total) onProgress(0, total);

    // Pictures go up before the list that mentions them, so other devices never see a piece without one.
    await inParallel(uploads, async ({ id, kind }) => {
      const photo = await db.photos.get(id);
      if (photo) await remote.upload(id, kind, unpack(photo[kind]));
      step();
    });
    const saved = same(all, there?.wardrobe) || (await remote.write(all, there?.revision ?? null));
    if (!saved) continue;
    await inParallel(downloads, async ({ id }) => {
      const file = files.get(id)!;
      const cutout = await pack(await remote.download(file.cutout!));
      const original = file.original ? await pack(await remote.download(file.original)) : cutout;
      await db.photos.put({ id, cutout, original });
      step();
    });

    const gone = new Set(all.gone.map((record) => record.id).filter((id) => !ids.has(id)));
    for (const [id, kinds] of files) {
      if (!gone.has(id)) continue;
      for (const fileId of Object.values(kinds)) await remote.remove(fileId);
    }
    await db.photos.bulkDelete([...held].filter((id) => gone.has(id)));
    return;
  }
  throw new Error('Another device is saving right now. Everworn will try again shortly.');
}
