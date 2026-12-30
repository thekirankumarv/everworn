import { colourName, harmony, hueGap, isNeutral, toLch } from './colour';
import type { Category, Item } from './types';

const pairs = <T>(a: T[]) => a.flatMap((x, n) => a.slice(n + 1).map((y) => [x, y] as const));

const matches = new Map<string, number>();
/** Colour match for a pair, remembered because the same pairs come up thousands of times. */
function match(a: string, b: string) {
  const key = a < b ? a + b : b + a;
  let m = matches.get(key);
  if (m === undefined) {
    if (matches.size > 50_000) matches.clear();
    matches.set(key, (m = harmony(a, b)));
  }
  return m;
}

export function score(items: Item[]) {
  const p = pairs(items);
  const colours = p.length ? p.reduce((s, [a, b]) => s + match(a.colour, b.colour), 0) / p.length : 0.5;
  const busy = items.filter((i) => i.pattern !== 'plain').length;
  const loved = items.filter((i) => i.favourite).length / items.length;
  return colours - Math.max(0, busy - 1) * 0.2 + loved * 0.05;
}

const lower = (i: Item) => colourName(i.colour).toLowerCase();

export type Verdict = 'great' | 'good' | 'bold';
export const verdict = (items: Item[]): Verdict => {
  const s = score(items);
  return s >= 0.85 ? 'great' : s >= 0.68 ? 'good' : 'bold';
};

export function reason(items: Item[]): string {
  if (verdict(items) === 'bold') {
    const [clash] = pairs(items).sort(([a, b], [c, d]) => match(a.colour, b.colour) - match(c.colour, d.colour));
    if (clash && match(clash[0].colour, clash[1].colour) < 0.6)
      return `The ${lower(clash[0])} ${clash[0].kind} and ${lower(clash[1])} ${clash[1].kind} compete for attention.`;
    if (items.filter((i) => i.pattern !== 'plain').length > 1)
      return 'Several patterns at once. It takes confidence, and that can be the point.';
  }
  const lead = items.find((i) => i.category === 'dress') ?? items.find((i) => i.category === 'top');
  const other =
    lead?.category === 'dress'
      ? items.find((i) => i.category === 'outerwear' || i.category === 'shoes')
      : items.find((i) => i.category === 'bottom');
  if (!lead || !other) return '';
  const [a, b] = [toLch(lead.colour), toLch(other.colour)];
  const [x, y] = [lower(lead), lower(other)];
  if (x === y) return `${colourName(lead.colour)} from top to bottom keeps it simple.`;
  if (isNeutral(a) && isNeutral(b))
    return Math.abs(a.l - b.l) > 0.3 ? `A clear contrast of ${x} and ${y}.` : `Quiet ${x} and ${y}, easy to dress up.`;
  if (isNeutral(a) || isNeutral(b))
    return isNeutral(a)
      ? `The ${x} stays quiet so the ${y} stands out.`
      : `The ${y} stays quiet so the ${x} stands out.`;
  const gap = hueGap(a, b);
  if (gap < 60) return `The ${x} and ${y} are close in colour, so they blend.`;
  if (gap > 150) return `The ${x} and ${y} are opposites, so each makes the other brighter.`;
  return `The ${x} and ${y} pull in different directions. It’s a bold mix.`;
}

export type Picks = Partial<Record<Category, string>>;

/** New picks for every category that isn't locked: a random draw, keeping the best matched of a handful. */
export function shuffle(
  pools: Partial<Record<Category, Item[]>>,
  now: Picks,
  locked: ReadonlySet<Category>,
  random: () => number = Math.random,
): Picks {
  const open = (Object.keys(pools) as Category[]).filter((c) => !locked.has(c) && pools[c]!.length);
  const find = (c: Category, id?: string) => pools[c]?.find((i) => i.id === id);
  const kept = [...locked].flatMap((c) => find(c, now[c]) ?? []);
  let best: Item[] = [];
  let top = -Infinity;
  for (let n = 0; n < 8; n++) {
    const drawn = open.map((c) => {
      const list = pools[c]!;
      const others = list.length > 1 ? list.filter((i) => i.id !== now[c]) : list;
      return others[Math.floor(random() * others.length)];
    });
    const s = score([...kept, ...drawn]);
    if (s > top) [best, top] = [drawn, s];
  }
  return { ...now, ...Object.fromEntries(best.map((i) => [i.category, i.id])) };
}
