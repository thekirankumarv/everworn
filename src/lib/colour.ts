export interface Lch {
  l: number;
  c: number;
  h: number;
}

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export function toLch(hex: string): Lch {
  const n = parseInt(hex.slice(1), 16);
  const r = linear(((n >> 16) & 255) / 255);
  const g = linear(((n >> 8) & 255) / 255);
  const b = linear((n & 255) / 255);
  const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
  const B = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
  return {
    l: 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S,
    c: Math.hypot(A, B),
    h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
  };
}

export const isNeutral = (c: Lch) => c.c < 0.045;

export function hueGap(a: Lch, b: Lch) {
  const d = Math.abs(a.h - b.h) % 360;
  return d > 180 ? 360 - d : d;
}

/** Perceptual distance in OKLab; about 0.02 is just noticeable. */
export function distance(a: string, b: string) {
  const x = toLch(a);
  const y = toLch(b);
  const rad = Math.PI / 180;
  return Math.hypot(
    x.l - y.l,
    x.c * Math.cos(x.h * rad) - y.c * Math.cos(y.h * rad),
    x.c * Math.sin(x.h * rad) - y.c * Math.sin(y.h * rad),
  );
}

/** 0 (clash) to 1 (easy match). */
export function harmony(a: string, b: string) {
  const x = toLch(a);
  const y = toLch(b);
  if (isNeutral(x) || isNeutral(y)) return Math.abs(x.l - y.l) < 0.08 ? 0.75 : 0.95;
  const gap = hueGap(x, y);
  if (gap < 30) return 0.85;
  if (gap > 150) return 0.8;
  if (gap < 60) return 0.65;
  return Math.max(x.c, y.c) > 0.14 ? 0.25 : 0.5;
}

const NAMES: [string, string][] = [
  ['Black', '#141414'],
  ['Charcoal', '#3c3f44'],
  ['Grey', '#8b8d90'],
  ['Silver', '#c4c6c8'],
  ['White', '#f7f7f5'],
  ['Cream', '#efe6d0'],
  ['Beige', '#d3bd9a'],
  ['Beige', '#d8cabb'],
  ['Tan', '#b58a5a'],
  ['Brown', '#6b4226'],
  ['Dark brown', '#3b2820'],
  ['Rust', '#a5522f'],
  ['Maroon', '#6a1526'],
  ['Red', '#c62031'],
  ['Coral', '#f0705a'],
  ['Orange', '#e87a1d'],
  ['Mustard', '#d09a1c'],
  ['Yellow', '#f2d34a'],
  ['Olive', '#6b6b2f'],
  ['Green', '#2e8048'],
  ['Mint', '#a9dcc3'],
  ['Teal', '#187a7c'],
  ['Sky blue', '#8fc1e6'],
  ['Light blue', '#a3b6c6'],
  ['Slate blue', '#5f7387'],
  ['Blue', '#2b62c0'],
  ['Navy', '#1d2747'],
  ['Purple', '#67379a'],
  ['Lavender', '#bba9dc'],
  ['Pink', '#ee9fbd'],
  ['Magenta', '#c2267d'],
];

export function colourName(hex: string) {
  return NAMES.reduce((best, n) => (distance(hex, n[1]) < distance(hex, best[1]) ? n : best))[0];
}
