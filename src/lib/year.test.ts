import { describe, expect, it } from 'vitest';
import type { Item } from './types';
import { reviewYear, yearOf } from './year';

const item = (p: Partial<Item>): Item => ({
  id: 'x',
  name: 'Item',
  category: 'top',
  kind: 'shirt',
  colour: '#1d2747',
  pattern: 'plain',
  fabric: 'cotton',
  seasons: ['summer'],
  occasions: ['casual'],
  favourite: false,
  inLaundry: false,
  worn: [],
  createdAt: '2026-01-01',
  ...p,
});

describe('yearOf', () => {
  const items = [
    item({ id: 'shirt', price: 900, worn: ['2025-12-31', '2026-03-01', '2026-03-02', '2026-04-01'] }),
    item({ id: 'jeans', category: 'bottom', colour: '#2b62c0', price: 3000, worn: ['2026-03-01', '2026-03-02'] }),
    item({ id: 'watch', category: 'accessory', worn: ['2026-03-01'] }),
    item({ id: 'coat', category: 'outerwear' }),
    item({ id: 'new', createdAt: '2027-01-02' }),
  ];

  it('counts only the wears in that year', () => {
    const year = yearOf(items, '2026')!;
    expect(year.wears).toBe(6);
    expect(year.days).toBe(3);
    expect(year.top.map((t) => [t.item.id, t.wears])).toEqual([
      ['shirt', 3],
      ['jeans', 2],
      ['watch', 1],
    ]);
  });
  it('finds the favourite colour, pair, month and best value', () => {
    const year = yearOf(items, '2026')!;
    expect(year.colour).toMatchObject({ name: 'Navy', share: 0.6 });
    expect(year.pair).toMatchObject({ days: 2 });
    expect(year.pair!.items.map((i) => i.id).sort()).toEqual(['jeans', 'shirt']);
    expect(year.month).toEqual({ index: 2, days: 2 });
    expect(year.value).toMatchObject({ item: { id: 'shirt' }, cost: 225 });
  });
  it('lists pieces that stayed home, but not ones bought later', () => {
    const year = yearOf(items, '2026')!;
    expect(year.rested.map((i) => i.id)).toEqual(['coat']);
    expect([year.used, year.owned]).toEqual([3, 4]);
  });
  it('has nothing to say about a year without wears', () => {
    expect(yearOf(items, '2024')).toBeUndefined();
    expect(yearOf([], '2026')).toBeUndefined();
  });
});

it('looks back at last year during January', () => {
  expect(reviewYear('2027-01-31')).toBe('2026');
  expect(reviewYear('2027-02-01')).toBe('2027');
});
