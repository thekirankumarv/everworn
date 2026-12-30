import { expect, it } from 'vitest';
import { addMonths, monthGrid, nextDays } from './calendar';

it('lays out a month from Monday', () => {
  const g = monthGrid('2027-01');
  expect(g.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
  expect(g).toHaveLength(35);
  expect(g.at(-1)).toBe('2027-01-31');
});
it('handles leap years and year ends', () => {
  expect(monthGrid('2028-02').filter(Boolean)).toHaveLength(29);
  expect([addMonths('2026-12', 1), addMonths('2027-01', -1)]).toEqual(['2027-01', '2026-12']);
});
it('counts days across a year end', () => {
  expect(nextDays('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
});
