import { describe, expect, it } from 'vitest';
import { reason, shuffle, verdict } from './match';
import { outfits, planTrip, planWeek } from './stylist';
import { CATEGORIES, type Item } from './types';

it('plans a long trip from a huge wardrobe quickly', () => {
  const items = Array.from({ length: 1600 }, (_, n): Item => ({
    id: `i${n}`,
    name: 'x',
    category: CATEGORIES[n % 8],
    kind: 'x',
    colour: `#${((n * 7919) % 0xffffff).toString(16).padStart(6, '0')}`,
    pattern: 'plain',
    fabric: '',
    seasons: ['winter'],
    occasions: ['casual', 'dinner'],
    favourite: false,
    inLaundry: false,
    worn: [],
    createdAt: '2026-01-01',
  }));
  const from = performance.now();
  expect(planTrip(items, { days: 21, season: 'winter', occasions: ['casual', 'dinner'] }).days).toHaveLength(21);
  expect(performance.now() - from).toBeLessThan(10_000);
}, 15_000);

const piece = (id: string, p: Partial<Item> = {}): Item => ({
  id,
  name: id,
  category: 'top',
  kind: 'shirt',
  colour: '#ffffff',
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
const casual = { occasion: 'casual', season: 'summer' } as const;
const closet = [
  piece('white'),
  piece('navy', { colour: '#1d2747' }),
  piece('red', { colour: '#c62031' }),
  piece('jeans', { category: 'bottom', kind: 'jeans', colour: '#2b62c0' }),
  piece('black', { category: 'bottom', kind: 'trousers', colour: '#141414' }),
  piece('boots', { category: 'shoes', kind: 'boots', colour: '#6b4226' }),
  piece('trainers', { category: 'shoes', kind: 'trainers', colour: '#f7f7f5' }),
  piece('coat', { category: 'outerwear', kind: 'coat', colour: '#3c3f44', seasons: ['winter'] }),
  piece('watch', { category: 'accessory', kind: 'watch', colour: '#d6d6d6' }),
];
const uses = (looks: { itemIds: string[] }[], id: string) => looks.filter((l) => l.itemIds.includes(id)).length;

describe('variety', () => {
  it('changes the shoes between looks when there is a choice', () => {
    const looks = outfits(closet, casual, 3);
    expect(uses(looks, 'boots')).toBeGreaterThan(0);
    expect(uses(looks, 'trainers')).toBeGreaterThan(0);
  });
  it('adds a layer only when the day needs one', () => {
    expect(uses(outfits(closet, casual), 'coat')).toBe(0);
    expect(uses(outfits(closet, { ...casual, layer: true }), 'coat')).toBe(3);
  });
});

describe('looks around a piece', () => {
  it('puts it in every look, whatever its category', () => {
    for (const id of ['red', 'black', 'trainers', 'watch']) {
      const looks = outfits(closet, { ...casual, around: id });
      expect(looks.length).toBeGreaterThan(0);
      expect(uses(looks, id)).toBe(looks.length);
    }
  });
  it('includes it even when its tags do not fit', () => {
    const looks = outfits(closet, { ...casual, around: 'coat' });
    expect(uses(looks, 'coat')).toBe(looks.length);
  });
});

describe('planWeek', () => {
  const week = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].map((date) => ({ date, ...casual }));
  it('dresses every day and never repeats the main pieces two days running', () => {
    const plan = planWeek(closet, week);
    expect(plan.map((d) => d.date)).toEqual(week.map((d) => d.date));
    plan
      .slice(1)
      .forEach((d, n) => expect(d.itemIds.slice(0, 2).some((id) => plan[n].itemIds.includes(id))).toBe(false));
  });
  it('skips days it cannot dress', () => {
    expect(planWeek(closet, [{ ...week[0], occasion: 'wedding' }, week[1]]).map((d) => d.date)).toEqual(['2026-12-29']);
  });
});

describe('fitting room', () => {
  const pools = { top: closet.slice(0, 3), bottom: closet.slice(3, 5), shoes: closet.slice(5, 7) };
  const now = { top: 'white', bottom: 'jeans', shoes: 'boots' };
  it('keeps locked pieces and changes the rest', () => {
    const next = shuffle(pools, now, new Set(['top']));
    expect(next.top).toBe('white');
    expect(next.bottom).toBe('black');
    expect(next.shoes).toBe('trainers');
  });
  it('leaves everything alone when all of it is locked', () => {
    expect(shuffle(pools, now, new Set(['top', 'bottom', 'shoes']))).toEqual(now);
  });
  it('explains a match and names a clash', () => {
    const red = piece('r', { colour: '#c62031' });
    const green = piece('g', { category: 'bottom', kind: 'skirt', colour: '#2e8048' });
    expect(verdict([closet[0], closet[4]])).toBe('great');
    expect(reason([closet[0], closet[3]])).toBe('The white stays quiet so the blue stands out.');
    expect(verdict([red, green])).toBe('bold');
    expect(reason([red, green])).toBe('The red shirt and green skirt compete for attention.');
  });
});
