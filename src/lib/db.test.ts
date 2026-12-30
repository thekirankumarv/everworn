import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, expect, it } from 'vitest';
import { importBackup, readBackup } from './backup';
import { db, onLocalChange, removeForGood, type StoredItem } from './db';

const item = (id: string): StoredItem => ({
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
});

beforeEach(async () => {
  await db.delete();
});

it('upgrades a wardrobe saved by the first version without losing anything', async () => {
  const old = new Dexie('everworn');
  old.version(1).stores({
    items: 'id, category, createdAt',
    photos: 'id',
    looks: 'id, createdAt',
    trips: 'id, start',
    meta: 'key',
  });
  await old.table('items').add(item('a'));
  await old.table('meta').add({ key: 'seeded', value: true });
  old.close();
  await db.open();
  expect(await db.items.get('a')).toMatchObject({ name: 'a', updatedAt: expect.any(String) });
  expect(await db.meta.get('seeded')).toBeTruthy();
});

it('stamps every change a person makes, but leaves synced times alone', async () => {
  await db.open();
  let changes = 0;
  const stop = onLocalChange(() => changes++);
  await db.items.add(item('a'));
  const first = (await db.items.get('a'))!.updatedAt!;
  await db.items.update('a', { favourite: true });
  await db.items
    .where('id')
    .equals('a')
    .modify((i) => {
      i.worn.push('2026-01-02');
    });
  expect((await db.items.get('a'))!.updatedAt! > first).toBe(true);
  expect(changes).toBe(3);
  await db.items.bulkPut([
    { ...item('a'), updatedAt: '2030-01-01T00:00:00.000Z' },
    { ...item('b'), updatedAt: '2030-01-01T00:00:00.000Z' },
  ]);
  expect((await db.items.toArray()).map((i) => i.updatedAt)).toEqual([
    '2030-01-01T00:00:00.000Z',
    '2030-01-01T00:00:00.000Z',
  ]);
  expect(changes).toBe(3);
  stop();
});

it('remembers what was deleted for good', async () => {
  await db.open();
  await db.items.add(item('a'));
  await removeForGood('items', ['a']);
  expect(await db.items.count()).toBe(0);
  expect((await db.gone.get('a'))?.at).toBeTruthy();
});

it('restores a backup made before the calendar existed', async () => {
  await db.open();
  const old = JSON.stringify({ app: 'everworn', version: 1, items: [item('a')], looks: [], trips: [], photos: [] });
  expect(await importBackup(readBackup(old))).toBe(1);
  expect((await db.items.get('a'))?.updatedAt).toBeTruthy();
});
