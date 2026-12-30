import { db, pack, RECORDS, unpack } from './db';
import type { PhotoKind, Remote } from './drive';
import { emptyWardrobe, merge, type Wardrobe } from './merge';
import { clearSamples } from './samples';

const TABLES = [db.items, db.looks, db.trips, db.plans, db.gone];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** This device's wardrobe. Sample pieces stay out of Drive. */
async function local(): Promise<Wardrobe> {
  const [items, looks, trips, plans, gone] = await Promise.all([db.items.toArray(), db.looks.toArray(), db.trips.toArray(), db.plans.toArray(), db.gone.toArray()]);
  return merge({ app: 'everworn', version: 1, items: items.filter((i) => !i.sample), looks, trips, plans, gone }, emptyWardrobe());
}

/** Brings Drive's records into this device, keeping anything edited while the sync was running. */
const apply = (incoming: Wardrobe) =>
  db.transaction('rw', TABLES, async () => {
    const mine = await local();
    const next = merge(mine, incoming);
    for (const name of RECORDS) {
      const had = new Map<string, unknown>(mine[name].map((r) => [r.id, r]));
      await db.table(name).bulkPut(next[name].filter((r) => !same(had.get(r.id), r)));
      const keep = new Set(next[name].map((r) => r.id));
      await db.table(name).bulkDelete([...had.keys()].filter((id) => !keep.has(id)));
    }
    await db.gone.clear();
    await db.gone.bulkPut(next.gone);
    return next;
  });

async function each<T>(list: T[], work: (t: T) => Promise<void>, step: () => void) {
  const queue = [...list];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let t = queue.shift(); t !== undefined; t = queue.shift()) {
      await work(t);
      step();
    }
  }));
}

/** One full round: merge the records, then move whichever pictures are missing on either side. */
export async function syncOnce(remote: Remote, onProgress: (done: number, total: number) => void = () => {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const there = await remote.read();
    if (there?.wardrobe.items.length && !(await db.items.filter((i) => !i.sample).count())) await clearSamples();
    const all = await apply(there?.wardrobe ?? emptyWardrobe());

    const files = await remote.photos();
    const ids = new Set(all.items.map((i) => i.id));
    const held = new Set(await db.photos.toCollection().primaryKeys());
    const up = [...held].filter((id) => ids.has(id)).flatMap((id) => (['cutout', 'original'] as PhotoKind[]).filter((k) => !files.get(id)?.[k]).map((kind) => ({ id, kind })));
    const down = all.items.filter((i) => !held.has(i.id) && files.get(i.id)?.cutout);
    let done = 0;
    const total = up.length + down.length;
    const step = () => onProgress(++done, total);
    if (total) onProgress(0, total);

    // Pictures go up before the list that mentions them, so other devices never see a piece without one.
    await each(up, async ({ id, kind }) => {
      const p = await db.photos.get(id);
      if (p) await remote.upload(id, kind, unpack(p[kind]));
    }, step);
    if (!same(all, there?.wardrobe) && !(await remote.write(all, there?.revision ?? null))) continue;
    await each(down, async ({ id }) => {
      const f = files.get(id)!;
      const cutout = await pack(await remote.download(f.cutout!));
      const original = f.original ? await pack(await remote.download(f.original)) : cutout;
      await db.photos.put({ id, cutout, original });
    }, step);

    const gone = new Set(all.gone.map((g) => g.id));
    for (const [id, f] of files) if (gone.has(id) && !ids.has(id)) for (const file of Object.values(f)) await remote.remove(file);
    await db.photos.bulkDelete([...held].filter((id) => gone.has(id) && !ids.has(id)));
    return;
  }
  throw new Error('Another device is saving right now. Everworn will try again shortly.');
}

