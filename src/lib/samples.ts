import { db, today, type StoredItem } from './db';
import type { Category, Occasion, Season } from './types';

type Row = [
  file: string,
  name: string,
  category: Category,
  kind: string,
  colour: string,
  pattern: string,
  fabric: string,
  seasons: Season[],
  occasions: Occasion[],
  price: number,
  wears: number,
];

const ALL: Season[] = ['summer', 'monsoon', 'winter'];

const ROWS: Row[] = [
  [
    'jacket',
    'Rust bomber jacket',
    'outerwear',
    'jacket',
    '#a85a3c',
    'plain',
    'nylon',
    ['winter', 'monsoon'],
    ['casual', 'dinner', 'travel'],
    3200,
    14,
  ],
  ['tee2', 'Lucky cat T-shirt', 'top', 't-shirt', '#d8cabb', 'printed', 'cotton', ALL, ['casual', 'travel'], 900, 22],
  [
    'trousers',
    'Rust canvas trousers',
    'bottom',
    'trousers',
    '#7d4220',
    'plain',
    'cotton',
    ALL,
    ['casual', 'dinner', 'office', 'travel'],
    2400,
    9,
  ],
  [
    'shirt1',
    'Dotted chambray shirt',
    'top',
    'shirt',
    '#3f5f7d',
    'dotted',
    'cotton',
    ALL,
    ['casual', 'dinner', 'office', 'travel'],
    1600,
    18,
  ],
  [
    'jeans',
    'Faded blue jeans',
    'bottom',
    'jeans',
    '#8fa9c4',
    'plain',
    'denim',
    ALL,
    ['casual', 'travel', 'dinner'],
    2800,
    41,
  ],
  [
    'cardigan',
    'Cream fringed poncho',
    'outerwear',
    'poncho',
    '#e2d6c1',
    'knitted',
    'cotton',
    ['winter', 'monsoon'],
    ['casual', 'dinner', 'travel'],
    2100,
    3,
  ],
  [
    'tee3',
    'Black T-shirt',
    'top',
    't-shirt',
    '#18181a',
    'plain',
    'cotton',
    ALL,
    ['casual', 'dinner', 'party', 'travel'],
    700,
    35,
  ],
  [
    'bag1',
    'Red structured handbag',
    'bag',
    'handbag',
    '#c8352c',
    'plain',
    'leather',
    ALL,
    ['dinner', 'party', 'office', 'wedding'],
    9500,
    6,
  ],
  [
    'boots',
    'Brown leather boots',
    'shoes',
    'boots',
    '#3a2620',
    'plain',
    'leather',
    ALL,
    ['casual', 'dinner', 'office', 'travel'],
    6400,
    27,
  ],
  [
    'heels',
    'Blue floral heels',
    'shoes',
    'heels',
    '#1c63a5',
    'floral',
    'satin',
    ['summer', 'winter'],
    ['dinner', 'party', 'wedding'],
    4200,
    2,
  ],
  [
    'earrings',
    'Sapphire drop earrings',
    'jewellery',
    'earrings',
    '#2a4d94',
    'plain',
    'crystal',
    ALL,
    ['dinner', 'party', 'wedding'],
    5200,
    4,
  ],
  [
    'sunnies',
    'Round gold sunglasses',
    'accessory',
    'sunglasses',
    '#3d5f5b',
    'plain',
    'metal',
    ALL,
    ['casual', 'travel'],
    2600,
    30,
  ],
  [
    'watch',
    'White leather watch',
    'accessory',
    'watch',
    '#d6d6d6',
    'plain',
    'leather',
    ALL,
    ['casual', 'office', 'dinner', 'travel'],
    7200,
    52,
  ],
];

const daysAgo = (n: number) => new Date(Date.parse(today()) - n * 86_400_000).toISOString().slice(0, 10);

let seeding: Promise<void> | undefined;

export const seedSamples = () => (seeding ??= seed());

async function seed() {
  if (await db.meta.get('seeded')) return;
  const items = ROWS.map(
    ([file, name, category, kind, colour, pattern, fabric, seasons, occasions, price, wears], n): StoredItem => ({
      id: `sample-${file}`,
      sample: `/samples/${file}.webp`,
      name,
      category,
      kind,
      colour,
      pattern,
      fabric,
      seasons,
      occasions,
      price,
      favourite: file === 'jacket' || file === 'boots',
      inLaundry: false,
      worn: Array.from({ length: wears }, (_, i) => daysAgo((wears - i) * 5 + (file === 'heels' ? 110 : 0))),
      createdAt: daysAgo(280 + n),
    }),
  );
  await db.transaction('rw', db.items, db.meta, async () => {
    if (await db.meta.get('seeded')) return;
    await db.items.bulkPut(items);
    await db.meta.put({ key: 'seeded', value: true });
  });
}

export const clearSamples = () =>
  db.transaction('rw', db.items, db.meta, async () => {
    await db.meta.put({ key: 'seeded', value: true });
    await db.items.filter((i) => !!i.sample).delete();
  });
