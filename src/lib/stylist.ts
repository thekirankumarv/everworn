import type { Brief } from './brief';
import { score } from './match';
import type { Category, Item, Occasion, Outfit, Season } from './types';
import { isActive } from './wardrobe';

const suits = (i: Item, b: Brief) =>
  isActive(i) && !i.inLaundry && i.occasions.includes(b.occasion) && i.seasons.includes(b.season);

const MOST = 30;
/** Very large wardrobes would take minutes to combine, so each category offers its favourites and longest unworn pieces. */
const shortlist = (list: Item[]) =>
  list.length <= MOST
    ? list
    : [...list]
        .sort(
          (a, b) =>
            Number(b.favourite) - Number(a.favourite) ||
            (a.worn.at(-1) ?? '').localeCompare(b.worn.at(-1) ?? '') ||
            a.id.localeCompare(b.id),
        )
        .slice(0, MOST);

const EXTRAS: Category[] = ['bag', 'jewellery', 'accessory'];

/** Ranked complete outfits built only from wearable items the person owns. With `vary`, neighbouring looks avoid sharing pieces. */
export function outfits(items: Item[], brief: Brief, limit = 3, vary = true): Outfit[] {
  const fixed = items.find((i) => i.id === brief.around && isActive(i));
  const layer = brief.layer ?? brief.season === 'winter';
  const pool = items.filter(
    (i) => suits(i, brief) || (layer && i.category === 'outerwear' && suits(i, { ...brief, season: 'winter' })),
  );
  const groups = new Map<Category, Item[]>();
  const of = (c: Category) => {
    if (!groups.has(c))
      groups.set(c, fixed?.category === c ? [fixed] : shortlist(pool.filter((i) => i.category === c)));
    return groups.get(c)!;
  };
  const dresses = fixed?.category === 'top' || fixed?.category === 'bottom' ? [] : of('dress');
  const separates = fixed?.category === 'dress' ? [] : of('top').flatMap((t) => of('bottom').map((b) => [t, b]));

  const finish = (base: Item[], recent: Map<string, number>) => {
    const tired = (i: Item) => (recent.get(i.id) ?? 0) * 0.06;
    let look = base;
    const add = (c: Category, optional: boolean) => {
      const [first, ...others] = of(c);
      if (!first) return;
      const value = (i: Item) => score([...look, i]) - tired(i);
      const pick = others.reduce((a, b) => (value(b) > value(a) ? b : a), first);
      if (!optional || pick === fixed || value(pick) + 0.05 >= score(look)) look = [...look, pick];
    };
    add('shoes', false);
    if (layer || fixed?.category === 'outerwear') add('outerwear', false);
    EXTRAS.forEach((c) => add(c, vary));
    return look;
  };

  const none = new Map<string, number>();
  const ranked = [...dresses.map((d) => [d]), ...separates]
    .map((base) => ({ base, key: base.map((i) => i.id).join(), score: score(finish(base, none)) }))
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));

  const chosen: Outfit[] = [];
  const leads = new Set<string>();
  while (chosen.length < limit && ranked.length) {
    const recent = new Map<string, number>();
    if (vary) chosen.slice(-2).forEach((o) => o.itemIds.forEach((id) => recent.set(id, (recent.get(id) ?? 0) + 1)));
    const fresh = ranked.some((r) => !leads.has(r.base[0].id));
    let at = -1;
    let top = -Infinity;
    ranked.forEach((r, n) => {
      if (fresh && leads.has(r.base[0].id)) return;
      const value = r.score - r.base.reduce((s, i) => s + (recent.get(i.id) ?? 0) * 0.12, 0);
      if (value > top) [at, top] = [n, value];
    });
    const [next] = ranked.splice(at, 1);
    const look = finish(next.base, recent);
    chosen.push({ itemIds: look.map((i) => i.id), score: score(look) });
    leads.add(next.base[0].id);
  }
  return chosen;
}

export interface DayBrief extends Brief {
  date: string;
}

export function planWeek(items: Item[], days: DayBrief[]): { date: string; itemIds: string[] }[] {
  const category = new Map(items.map((i) => [i.id, i.category]));
  const isMain = (id: string) => ['top', 'bottom', 'dress'].includes(category.get(id)!);
  const last = new Map<string, number>();
  const ideas = new Map<string, Outfit[]>();
  return days.flatMap((day, n) => {
    const key = [day.occasion, day.season, day.layer].join();
    if (!ideas.has(key)) ideas.set(key, outfits(items, day, 40));
    const options = ideas.get(key)!;
    if (!options.length) return [];
    const value = (o: Outfit) =>
      o.score - o.itemIds.filter(isMain).reduce((s, id) => s + (last.has(id) ? 0.9 / (n - last.get(id)!) : 0), 0);
    const pick = options.reduce((a, b) => (value(b) > value(a) ? b : a));
    pick.itemIds.forEach((id) => last.set(id, n));
    return [{ date: day.date, itemIds: pick.itemIds }];
  });
}

export interface Trip {
  days: number;
  season: Season;
  occasions: Occasion[];
}

export interface TripPlan {
  days: { day: number; occasion: Occasion; itemIds: string[] }[];
  packing: string[];
  missing: Occasion[];
}

/** Rotates the trip's occasions across days, preferring pieces already packed but never repeating yesterday's look. */
export function planTrip(items: Item[], trip: Trip): TripPlan {
  const packed = new Set<string>();
  const missing = new Set<Occasion>();
  const days: TripPlan['days'] = [];
  const ideas = new Map(
    trip.occasions.map((o) => [o, outfits(items, { occasion: o, season: trip.season }, 24, false)]),
  );
  for (let day = 1; day <= trip.days; day++) {
    const occasion = trip.occasions[(day - 1) % trip.occasions.length];
    const options = ideas.get(occasion)!;
    const yesterday = days.at(-1)?.itemIds[0];
    const wears = (id: string) => days.filter((d) => d.itemIds.includes(id)).length;
    const value = (o: Outfit) => {
      const extra = o.itemIds.filter((id) => !packed.has(id)).length;
      return o.score - extra * 0.12 - wears(o.itemIds[0]) * 0.45 - (o.itemIds[0] === yesterday ? 1 : 0);
    };
    if (!options.length) {
      missing.add(occasion);
      continue;
    }
    const pick = options.reduce((a, b) => (value(b) > value(a) ? b : a));
    pick.itemIds.forEach((id) => packed.add(id));
    days.push({ day, occasion, itemIds: pick.itemIds });
  }
  return { days, packing: [...packed], missing: [...missing] };
}

export function swaps<T extends Item>(items: T[], look: string[], id: string, brief: Brief): T[] {
  const out = items.find((i) => i.id === id);
  if (!out) return [];
  const rest = items.filter((i) => look.includes(i.id) && i.id !== id);
  return items
    .filter((i) => i.category === out.category && !look.includes(i.id) && suits(i, brief))
    .sort((a, b) => score([...rest, b]) - score([...rest, a]));
}
