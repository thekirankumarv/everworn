import { expect, it } from 'vitest';
import { planTrip } from './stylist';
import { CATEGORIES, type Item } from './types';

it('plans a long trip from a huge wardrobe quickly', () => {
  const items = Array.from({ length: 1600 }, (_, n): Item => ({ id: `i${n}`, name: 'x', category: CATEGORIES[n % 8], kind: 'x', colour: `#${((n * 7919) % 0xffffff).toString(16).padStart(6, '0')}`, pattern: 'plain', fabric: '', seasons: ['winter'], occasions: ['casual', 'dinner'], favourite: false, inLaundry: false, worn: [], createdAt: '2026-01-01' }));
  const from = performance.now();
  expect(planTrip(items, { days: 21, season: 'winter', occasions: ['casual', 'dinner'] }).days).toHaveLength(21);
  expect(performance.now() - from).toBeLessThan(10_000);
}, 15_000);
