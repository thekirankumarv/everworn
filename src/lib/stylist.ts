import { harmony } from './colour';
import type { Category, Item, Occasion, Outfit, Season } from './types';
import { isActive } from './wardrobe';

export interface Brief {
  occasion: Occasion;
  season: Season;
}

const suits = (i: Item, b: Brief) => isActive(i) && !i.inLaundry && i.occasions.includes(b.occasion) && i.seasons.includes(b.season);

const pairs = <T,>(a: T[]) => a.flatMap((x, n) => a.slice(n + 1).map((y) => [x, y] as const));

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

function score(items: Item[]) {
  const p = pairs(items);
  const colours = p.length ? p.reduce((s, [a, b]) => s + match(a.colour, b.colour), 0) / p.length : 0.5;
  const busy = items.filter((i) => i.pattern !== 'plain').length;
  const loved = items.filter((i) => i.favourite).length / items.length;
  return colours - Math.max(0, busy - 1) * 0.2 + loved * 0.05;
}

const best = (base: Item[], options: Item[]) =>
  options.length ? [...base, options.reduce((a, b) => (score([...base, b]) > score([...base, a]) ? b : a))] : base;

const MOST = 30;
/** Very large wardrobes would take minutes to combine, so each category offers its favourites and longest unworn pieces. */
const shortlist = (list: Item[]) =>
  list.length <= MOST ? list : [...list].sort((a, b) => Number(b.favourite) - Number(a.favourite) || (a.worn.at(-1) ?? '').localeCompare(b.worn.at(-1) ?? '') || a.id.localeCompare(b.id)).slice(0, MOST);

/** Ranked complete outfits built only from wearable items the person owns. */
export function outfits(items: Item[], brief: Brief, limit = 3): Outfit[] {
  const pool = items.filter((i) => suits(i, brief));
  const groups = new Map<Category, Item[]>();
  const of = (c: Category) => {
    if (!groups.has(c)) groups.set(c, shortlist(pool.filter((i) => i.category === c)));
    return groups.get(c)!;
  };
  const bases = [...of('dress').map((d) => [d]), ...of('top').flatMap((t) => of('bottom').map((b) => [t, b]))];
  const ranked = bases
    .map((base) => {
      let look = best(base, of('shoes'));
      if (brief.season === 'winter') look = best(look, of('outerwear'));
      look = best(look, of('bag'));
      look = best(look, of('jewellery'));
      look = best(look, of('accessory'));
      return { itemIds: look.map((i) => i.id), score: score(look) };
    })
    .sort((a, b) => b.score - a.score || a.itemIds.join().localeCompare(b.itemIds.join()));

  const chosen: Outfit[] = [];
  const used = new Set<string>();
  for (const pass of [true, false])
    for (const o of ranked) {
      if (chosen.length >= limit) return chosen;
      if (chosen.includes(o) || (pass && used.has(o.itemIds[0]))) continue;
      chosen.push(o);
      used.add(o.itemIds[0]);
    }
  return chosen;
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
  const ideas = new Map(trip.occasions.map((o) => [o, outfits(items, { occasion: o, season: trip.season }, 24)]));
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

/** Other wearable pieces that could replace one in a look, best match first. */
export function swaps(items: Item[], look: string[], id: string, brief: Brief): Item[] {
  const out = items.find((i) => i.id === id);
  if (!out) return [];
  const rest = items.filter((i) => look.includes(i.id) && i.id !== id);
  return items
    .filter((i) => i.category === out.category && !look.includes(i.id) && suits(i, brief))
    .sort((a, b) => score([...rest, b]) - score([...rest, a]));
}

const HINTS: [Occasion, RegExp][] = [
  ['wedding', /wedding|shaadi|sangeet|mehendi|reception|engagement/],
  ['party', /party|birthday|club|diwali|holi|eid|christmas|festiv|new year|celebrat/],
  ['office', /office|work|meeting|interview|client|present/],
  ['sport', /gym|run|yoga|sport|hike|hiking|trek|workout|cricket/],
  ['travel', /travel|trip|flight|airport|holiday|vacation|train|road/],
  ['dinner', /dinner|date|restaurant|lunch|brunch|drinks|movie/],
  ['casual', /casual|weekend|home|errand|coffee|college|friends|shopping/],
];
const WEATHER: [Season, RegExp][] = [
  ['monsoon', /rain|monsoon|wet|drizzl/],
  ['winter', /winter|cold|chilly|snow|freez/],
  ['summer', /summer|hot|sunny|warm|beach|humid/],
];

/** Picks up the occasion and weather from a plain description, without AI. */
export function readBrief(text: string): Partial<Brief> {
  const t = text.toLowerCase();
  const occasion = HINTS.find(([, r]) => r.test(t))?.[0];
  const season = WEATHER.find(([, r]) => r.test(t))?.[0];
  return { ...(occasion && { occasion }), ...(season && { season }) };
}

export const seasonNow = (month: number): Season => (month >= 5 && month <= 8 ? 'monsoon' : month >= 10 || month <= 1 ? 'winter' : 'summer');
