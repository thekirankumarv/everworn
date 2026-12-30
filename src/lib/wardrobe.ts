import { colourName, distance } from './colour';
import type { Category, Item, Occasion, Season } from './types';

export interface Filters {
  query?: string;
  category?: Category;
  season?: Season;
  occasion?: Occasion;
  favourites?: boolean;
}

const words = (s: string) => s.toLowerCase().normalize('NFKD').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export const isActive = (i: Item) => !i.deletedAt;

export function suggestName(i: Pick<Item, 'colour' | 'pattern' | 'fabric' | 'kind'>) {
  const parts = [colourName(i.colour), i.pattern === 'plain' ? '' : i.pattern, i.fabric, i.kind].filter(Boolean).join(' ').toLowerCase();
  return parts.charAt(0).toUpperCase() + parts.slice(1);
}

export function search(items: Item[], f: Filters) {
  const terms = words(f.query ?? '');
  return items.filter((i) => {
    if (!isActive(i)) return false;
    if (f.category && i.category !== f.category) return false;
    if (f.season && !i.seasons.includes(f.season)) return false;
    if (f.occasion && !i.occasions.includes(f.occasion)) return false;
    if (f.favourites && !i.favourite) return false;
    const text = words([i.name, i.kind, i.category, i.pattern, i.fabric, colourName(i.colour), ...i.seasons, ...i.occasions].join(' '));
    return terms.every((t) => text.some((w) => w.startsWith(t)));
  });
}

/** Pairs of the same kind and pattern whose colours look alike. */
export function duplicates(items: Item[]): [Item, Item][] {
  const list = items.filter((i) => isActive(i) && !i.unsorted);
  const pairs: [Item, Item][] = [];
  list.forEach((a, n) => {
    for (const b of list.slice(n + 1))
      if (a.category === b.category && a.kind.toLowerCase() === b.kind.toLowerCase() && a.pattern === b.pattern && distance(a.colour, b.colour) < 0.07) pairs.push([a, b]);
  });
  return pairs;
}

export const costPerWear = (i: Item) => (i.price === undefined ? undefined : i.price / Math.max(1, i.worn.length));

export function unworn(items: Item[], today: string, days = 90) {
  const cutoff = Date.parse(today) - days * 86_400_000;
  return items.filter((i) => isActive(i) && Date.parse(i.worn.at(-1) ?? i.createdAt) < cutoff);
}

const NEEDS: [Category[], string][] = [
  [['top', 'dress'], 'a top or a dress'],
  [['bottom', 'dress'], 'bottoms or a dress'],
  [['shoes'], 'shoes'],
];

/** Occasions the person already dresses for but can't complete with what they own. */
export function gaps(items: Item[]) {
  const mine = items.filter(isActive);
  const occasions = [...new Set(mine.flatMap((i) => i.occasions))];
  return occasions.flatMap((occasion) => NEEDS.filter(([cats]) => !mine.some((i) => cats.includes(i.category) && i.occasions.includes(occasion))).map(([, need]) => ({ occasion, need })));
}

/** Owned pieces in the same category closest in colour to something being considered. */
export function lookalikes(items: Item[], category: Category, colour: string) {
  return items
    .filter((i) => isActive(i) && i.category === category)
    .map((item) => ({ item, gap: distance(item.colour, colour) }))
    .filter((m) => m.gap < 0.16)
    .sort((a, b) => a.gap - b.gap);
}
