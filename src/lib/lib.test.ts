import { describe, expect, it } from 'vitest';
import { colourName, distance, harmony } from './colour';
import { readBrief, seasonNow } from './brief';
import { outfits, planTrip, swaps } from './stylist';
import type { Item } from './types';
import { costPerWear, duplicates, gaps, lookalikes, search, suggestName, unworn } from './wardrobe';

let n = 0;
const item = (p: Partial<Item>): Item => ({
  id: `i${++n}`,
  name: 'Item',
  category: 'top',
  kind: 'shirt',
  colour: '#ffffff',
  pattern: 'plain',
  fabric: 'cotton',
  seasons: ['summer', 'winter'],
  occasions: ['casual', 'dinner'],
  favourite: false,
  inLaundry: false,
  worn: [],
  createdAt: '2026-01-01',
  ...p,
});

const closet = () => [
  item({ id: 'white', name: 'White shirt' }),
  item({ id: 'navy', name: 'Navy shirt', colour: '#1d2747' }),
  item({ id: 'jeans', category: 'bottom', kind: 'jeans', colour: '#2b62c0', fabric: 'denim' }),
  item({ id: 'black', category: 'bottom', kind: 'trousers', colour: '#141414' }),
  item({ id: 'boots', category: 'shoes', kind: 'boots', colour: '#6b4226', fabric: 'leather' }),
  item({ id: 'coat', category: 'outerwear', kind: 'coat', colour: '#3c3f44', seasons: ['winter'] }),
];

describe('colour', () => {
  it('names common garment colours', () => {
    expect(colourName('#1c2648')).toBe('Navy');
    expect(colourName('#fafafa')).toBe('White');
    expect(colourName('#c5202f')).toBe('Red');
    expect(colourName('#3a2620')).toBe('Dark brown');
    expect(colourName('#d8cabb')).toBe('Beige');
  });
  it('is zero distance from itself and larger across hues', () => {
    expect(distance('#c62031', '#c62031')).toBeCloseTo(0);
    expect(distance('#c62031', '#2b62c0')).toBeGreaterThan(0.2);
  });
  it('rates neutrals above clashing brights', () => {
    expect(harmony('#141414', '#c62031')).toBeGreaterThan(harmony('#c62031', '#2e8048'));
  });
});

describe('wardrobe', () => {
  it('matches every search word by prefix, including colour', () => {
    expect(search(closet(), { query: 'nav shi' }).map((i) => i.id)).toEqual(['navy']);
    expect(search(closet(), { query: 'navy boots' })).toEqual([]);
  });
  it('hides deleted items and applies filters', () => {
    const items = [...closet(), item({ id: 'gone', deletedAt: '2026-02-01' })];
    expect(search(items, {}).some((i) => i.id === 'gone')).toBe(false);
    expect(search(items, { category: 'shoes' }).map((i) => i.id)).toEqual(['boots']);
  });
  it('suggests a readable name', () => {
    expect(suggestName({ colour: '#1d2747', pattern: 'striped', fabric: 'linen', kind: 'Shirt' })).toBe(
      'Navy striped linen shirt',
    );
  });
  it('flags near-identical items only', () => {
    const twin = item({ id: 'navy2', colour: '#1f2a4b' });
    expect(duplicates([...closet(), twin]).map((p) => p.map((i) => i.id))).toEqual([['navy', 'navy2']]);
  });
  it('works out cost per wear and unworn items', () => {
    expect(costPerWear(item({ price: 900, worn: ['2026-01-02', '2026-01-03', '2026-01-04'] }))).toBe(300);
    expect(costPerWear(item({ price: 900 }))).toBe(900);
    expect(costPerWear(item({}))).toBeUndefined();
    const items = [item({ id: 'old' }), item({ id: 'recent', worn: ['2026-06-20'] })];
    expect(unworn(items, '2026-07-01').map((i) => i.id)).toEqual(['old']);
  });
});

describe('stylist', () => {
  it('builds complete, distinct outfits from owned items', () => {
    const items = closet();
    const looks = outfits(items, { occasion: 'dinner', season: 'winter' });
    expect(looks).toHaveLength(3);
    expect(new Set(looks.map((l) => l.itemIds.join())).size).toBe(3);
    for (const l of looks) {
      expect(l.itemIds).toContain('boots');
      expect(l.itemIds).toContain('coat');
      expect(l.itemIds.every((id) => items.some((i) => i.id === id))).toBe(true);
    }
  });
  it('leaves out laundry and unsuitable items', () => {
    const items = closet().map((i) => (i.id === 'white' ? { ...i, inLaundry: true } : i));
    expect(outfits(items, { occasion: 'casual', season: 'summer' }, 10).flatMap((o) => o.itemIds)).not.toContain(
      'white',
    );
    expect(outfits(items, { occasion: 'wedding', season: 'summer' })).toEqual([]);
  });
  it('plans every trip day, reuses pieces and varies the first piece', () => {
    const plan = planTrip(closet(), { days: 4, season: 'winter', occasions: ['casual', 'dinner'] });
    expect(plan.days).toHaveLength(4);
    expect(plan.packing.length).toBeLessThanOrEqual(6);
    plan.days.slice(1).forEach((d, i) => expect(d.itemIds[0]).not.toBe(plan.days[i].itemIds[0]));
  });
  it('reports occasions it cannot dress', () => {
    expect(planTrip(closet(), { days: 2, season: 'winter', occasions: ['casual', 'wedding'] }).missing).toEqual([
      'wedding',
    ]);
  });
});

describe('advice', () => {
  it('reads an occasion and weather from plain words', () => {
    expect(readBrief('Rainy dinner with my wife')).toEqual({ occasion: 'dinner', season: 'monsoon' });
    expect(readBrief('My cousin\u2019s wedding dinner')).toEqual({ occasion: 'wedding' });
    expect(readBrief('asdf')).toEqual({});
  });
  it('follows the Indian seasons', () => {
    expect([0, 3, 7, 11].map(seasonNow)).toEqual(['winter', 'summer', 'monsoon', 'winter']);
  });
  it('offers swaps from the same category only', () => {
    expect(
      swaps(closet(), ['white', 'jeans', 'boots'], 'white', { occasion: 'casual', season: 'summer' }).map((i) => i.id),
    ).toEqual(['navy']);
    expect(swaps(closet(), ['white', 'jeans', 'boots'], 'boots', { occasion: 'casual', season: 'summer' })).toEqual([]);
  });
  it('spots gaps for occasions already dressed for', () => {
    const items = [...closet(), item({ occasions: ['office'] })];
    expect(gaps(items)).toEqual([
      { occasion: 'office', need: 'bottoms or a dress' },
      { occasion: 'office', need: 'shoes' },
    ]);
  });
  it('finds what a new buy would repeat', () => {
    expect(lookalikes(closet(), 'top', '#1f2a4b').map((m) => m.item.id)).toEqual(['navy']);
    expect(lookalikes(closet(), 'shoes', '#1f2a4b')).toEqual([]);
  });
});
