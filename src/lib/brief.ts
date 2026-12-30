import type { Occasion, Season } from './types';

export interface Brief {
  occasion: Occasion;
  season: Season;
  /** Whether to add outerwear. Follows the season when left out. */
  layer?: boolean;
  /** A piece every look must include, even if its tags don't fit. */
  around?: string;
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

export function readBrief(text: string): Partial<Brief> {
  const t = text.toLowerCase();
  const occasion = HINTS.find(([, r]) => r.test(t))?.[0];
  const season = WEATHER.find(([, r]) => r.test(t))?.[0];
  return { ...(occasion && { occasion }), ...(season && { season }) };
}

export const seasonNow = (month: number): Season =>
  month >= 5 && month <= 8 ? 'monsoon' : month >= 10 || month <= 1 ? 'winter' : 'summer';
