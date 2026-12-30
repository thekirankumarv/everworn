import { expect, it } from 'vitest';
import { bounds, mainColour, removeSpecks } from './mask';

const grid = (rows: string[]) =>
  new Uint8ClampedArray(
    rows
      .join('')
      .split('')
      .map((c) => (c === '#' ? 255 : c === '.' ? 0 : 10)),
  );

it('removes specks and keeps separate large parts', () => {
  const a = grid(['####....', '####...#', '####....', '........', '.####...', '.####...']);
  removeSpecks(a, 8, 6, 0.2);
  expect(a[15]).toBe(0);
  expect(a[0]).toBe(255);
  expect(a[33]).toBe(255);
});

it('finds the visible bounds', () => {
  const px = new Uint8ClampedArray(5 * 4 * 4);
  px[(1 * 5 + 2) * 4 + 3] = 255;
  px[(2 * 5 + 3) * 4 + 3] = 255;
  expect(bounds(px, 5, 4)).toEqual({ left: 2, top: 1, width: 2, height: 2 });
  expect(bounds(new Uint8ClampedArray(16), 2, 2)).toBeNull();
});

it('picks the most common opaque colour', () => {
  const px = new Uint8ClampedArray([200, 30, 30, 255, 202, 31, 30, 255, 0, 0, 255, 255, 0, 255, 0, 0]);
  expect(mainColour(px)).toBe('#c91f1e');
  expect(mainColour(new Uint8ClampedArray(4))).toBe('#8b8d90');
});
