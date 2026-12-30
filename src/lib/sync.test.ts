import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeGoogle } from '@/test/google';
import { db, pack, removeForGood, type StoredItem } from './db';
import { createDrive, SignedOutError } from './drive';
import { seedSamples } from './samples';
import { syncOnce } from './sync';

const item = (id: string, over: Partial<StoredItem> = {}): StoredItem => ({
  id,
  name: id,
  category: 'top',
  kind: 'shirt',
  colour: '#112233',
  pattern: 'plain',
  fabric: 'cotton',
  seasons: [],
  occasions: [],
  favourite: false,
  inLaundry: false,
  worn: [],
  createdAt: '2026-01-01',
  ...over,
});
const wipe = () => Promise.all([db.items, db.photos, db.looks, db.trips, db.plans, db.gone].map((t) => t.clear()));
const picture = (t: string) => pack(new Blob([t], { type: 'image/webp' }));

let google: FakeGoogle;
const drive = () => createDrive(async () => 'drive-token');

beforeEach(async () => {
  google = new FakeGoogle();
  vi.stubGlobal('fetch', google.fetch);
  await wipe();
});
afterEach(() => vi.unstubAllGlobals());

const addPiece = async (id: string, name = id) => {
  await db.items.add(item(id, { name }));
  await db.photos.add({ id, cutout: await picture(`${id} cut`), original: await picture(`${id} raw`) });
};

it('moves pieces and pictures to a second device', async () => {
  await addPiece('a', 'Blue shirt');
  await db.items.add(item('sample-x', { sample: '/x.webp' }));
  await syncOnce(drive());
  expect(google.wardrobe().items.map((i: StoredItem) => i.id)).toEqual(['a']);
  const pictures = google.find('photo').map((f) => f.name);
  expect(pictures.sort()).toEqual(['photo_a_cutout', 'photo_a_original']);

  await wipe();
  await db.items.add(item('sample-y', { sample: '/y.webp' }));
  await syncOnce(drive());
  expect((await db.items.toArray()).map((i) => i.name)).toEqual(['Blue shirt']);
  await seedSamples();
  expect(await db.items.count()).toBe(1);
  const p = (await db.photos.get('a'))!;
  expect([p.cutout, p.original].map((x) => Buffer.from(x.bytes).toString())).toEqual(['a cut', 'a raw']);
});

it('does nothing when nothing changed', async () => {
  await addPiece('a');
  await syncOnce(drive());
  const before = google.files.map((f) => f.revisions.length);
  await syncOnce(drive());
  expect(google.files.map((f) => f.revisions.length)).toEqual(before);
});

it('combines edits made on two devices', async () => {
  await addPiece('a');
  await addPiece('b');
  await syncOnce(drive());
  const w = google.wardrobe();
  w.items[0] = { ...w.items[0], name: 'Renamed elsewhere', updatedAt: '2030-01-01T00:00:00.000Z' };
  google.save(JSON.stringify(w));
  await db.items.update('b', { favourite: true });
  await syncOnce(drive());
  expect((await db.items.get('a'))?.name).toBe('Renamed elsewhere');
  expect(google.wardrobe().items[1].favourite).toBe(true);
});

it('deletes for good everywhere, including the pictures', async () => {
  await addPiece('a');
  await syncOnce(drive());
  const old = google.wardrobe();
  await removeForGood('items', ['a']);
  await syncOnce(drive());
  expect(google.find('photo')).toHaveLength(0);
  google.save(JSON.stringify(old));
  await syncOnce(drive());
  expect(await db.items.count()).toBe(0);
  expect(google.wardrobe().items).toEqual([]);
});

it('keeps a change that another device saves at the same moment', async () => {
  await addPiece('a');
  await syncOnce(drive());
  await db.items.update('a', { favourite: true });
  google.beforeSave = () => {
    const w = google.wardrobe();
    google.save(JSON.stringify({ ...w, items: [...w.items, item('late', { updatedAt: new Date().toISOString() })] }));
  };
  await syncOnce(drive());
  expect(google.wardrobe().items.map((i: StoredItem) => i.id)).toEqual(['a', 'late']);
  expect(google.wardrobe().items[0].favourite).toBe(true);
});

it('leaves both sides alone when the Drive file is damaged', async () => {
  await addPiece('a');
  await syncOnce(drive());
  google.save('{"app":"everworn"');
  await expect(syncOnce(drive())).rejects.toThrow('nothing was changed');
  expect(await db.items.count()).toBe(1);
  expect(google.find('wardrobe')[0].revisions.at(-1)!.data.toString()).toBe('{"app":"everworn"');
});

it('keeps saving, and still notices other devices, when Drive gives no revisions', async () => {
  google.givesRevisions = false;
  await addPiece('a');
  await syncOnce(drive());
  await db.items.update('a', { favourite: true });
  await syncOnce(drive());
  expect(google.wardrobe().items[0].favourite).toBe(true);
  const there = (await drive().read())!;
  google.save(JSON.stringify({ ...there.wardrobe, items: [...there.wardrobe.items, item('late')] }));
  expect(await drive().write(there.wardrobe, there.revision)).toBe(false);
});

it('deletes every hidden file, and the wardrobe last', async () => {
  await addPiece('a');
  await syncOnce(drive());
  const order: string[] = [];
  const all = google.files.map((f) => [f.id, f.name]);
  const real = google.fetch;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') order.push(all.find(([id]) => input.endsWith(id))![1]);
    return real(input, init);
  });
  await drive().removeAll();
  expect(google.files).toEqual([]);
  expect(order).toHaveLength(3);
  expect(order.at(-1)).toBe('wardrobe.json');
});

it('reports a lost sign-in', async () => {
  await expect(syncOnce(createDrive(async () => 'expired'))).rejects.toBeInstanceOf(SignedOutError);
});
