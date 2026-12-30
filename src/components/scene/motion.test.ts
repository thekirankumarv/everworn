import { expect, it } from 'vitest';
import { place, settle, stepSwing } from './motion';

it('comes to rest after a push', () => {
  let s = { angle: 0, speed: 0 };
  for (let i = 0; i < 6; i++) s = stepSwing(s, 40, 1 / 60);
  expect(Math.abs(s.angle)).toBeGreaterThan(0.05);
  for (let i = 0; i < 400; i++) s = stepSwing(s, 0, 1 / 60);
  expect(Math.abs(s.angle)).toBeLessThan(0.001);
});

it('stays bounded after a long frame', () => {
  expect(Math.abs(stepSwing({ angle: 0, speed: 0 }, 1e6, 5).angle)).toBeLessThanOrEqual(0.7);
});

it('faces the centre piece forward and keeps the order of the rest', () => {
  expect(place(0)).toMatchObject({ x: 0, z: 0.75 });
  const xs = [-3, -2, -1, 0, 1, 2, 3].map((d) => place(d).x);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
});

it('settles on a real item', () => {
  expect(settle(1.4, 0, 5)).toBe(1);
  expect(settle(1.4, 6, 5)).toBe(3);
  expect(settle(4, 50, 5)).toBe(4);
  expect(settle(0, -50, 5)).toBe(0);
});
