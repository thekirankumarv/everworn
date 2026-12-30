import { describe, expect, it } from 'vitest';
import type { StoredItem } from './db';
import { emptyWardrobe, merge, readWardrobe, type Wardrobe } from './merge';

const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
const now = Date.parse(at(60));
const item = (id: string, n: number, name = id): StoredItem => ({
  id,
  name,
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
  createdAt: at(0),
  updatedAt: at(n),
});
const has = (over: Partial<Wardrobe>): Wardrobe => ({ ...emptyWardrobe(), ...over });

describe('merge', () => {
  it('keeps pieces from both sides and the newest edit of each', () => {
    const m = merge(
      has({ items: [item('a', 1), item('b', 5, 'new')] }),
      has({ items: [item('b', 2, 'old'), item('c', 1)] }),
      now,
    );
    expect(m.items.map((i) => i.name)).toEqual(['a', 'new', 'c']);
  });
  it('gives the same result either way round, even when times tie', () => {
    const a = has({ items: [item('a', 1, 'one'), item('b', 3)], gone: [{ id: 'c', at: at(2) }] });
    const b = has({ items: [item('a', 1, 'two'), item('c', 1)] });
    expect(merge(a, b, now)).toEqual(merge(b, a, now));
    expect(merge(merge(a, b, now), b, now)).toEqual(merge(a, b, now));
  });
  it('does not bring back something deleted for good', () => {
    const m = merge(has({ gone: [{ id: 'a', at: at(5) }] }), has({ items: [item('a', 4)] }), now);
    expect(m.items).toEqual([]);
    expect(m.gone).toHaveLength(1);
  });
  it('keeps a piece restored after it was deleted', () => {
    const m = merge(has({ gone: [{ id: 'a', at: at(5) }] }), has({ items: [item('a', 6)] }), now);
    expect(m.items).toHaveLength(1);
    expect(m.gone).toEqual([]);
  });
});

describe('readWardrobe', () => {
  it('reads back what was written', () => {
    const w = has({ items: [item('a', 1)] });
    expect(readWardrobe(JSON.stringify(w))).toEqual(w);
  });
  it.each([
    '',
    '{}',
    JSON.stringify({ ...emptyWardrobe(), items: [{ id: 'x' }] }),
    JSON.stringify({ ...emptyWardrobe(), version: 2 }),
  ])('refuses a damaged file', (t) => {
    expect(() => readWardrobe(t)).toThrow('nothing was changed');
  });
});
