import { useSyncExternalStore } from 'react';
import type { Season } from './types';

export interface City {
  name: string;
  lat: number;
  lon: number;
}

export interface DayWeather {
  date: string;
  code: number;
  high: number;
  low: number;
  rain: number;
}

interface Saved {
  city?: City;
  days: DayWeather[];
  at: number;
}

const KEY = 'everworn.weather';
const FRESH_MS = 3 * 3_600_000;
const EMPTY: Saved = { days: [], at: 0 };

const WORDS: [number, string][] = [
  [0, 'clear'],
  [2, 'partly cloudy'],
  [3, 'cloudy'],
  [48, 'foggy'],
  [57, 'drizzle'],
  [67, 'rain'],
  [77, 'snow'],
  [82, 'showers'],
  [86, 'snow showers'],
  [99, 'thunderstorms'],
];
export const sky = (code: number) => (WORDS.find(([most]) => code <= most) ?? WORDS.at(-1)!)[1];

const snows = (d: DayWeather) => (d.code >= 71 && d.code <= 77) || d.code === 85 || d.code === 86;
export const isWet = (d: DayWeather) => !snows(d) && (d.rain >= 60 || d.code >= 61);

export function dressFor(d: DayWeather): { season: Season; layer: boolean } {
  const season: Season = d.high < 20 || snows(d) ? 'winter' : isWet(d) ? 'monsoon' : 'summer';
  return { season, layer: d.high < 23 || d.low < 13 };
}

const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function readForecast(body: unknown): DayWeather[] {
  const d = (body as { daily?: Record<string, unknown[]> } | null)?.daily;
  if (!Array.isArray(d?.time)) throw new Error('The forecast couldn’t be read.');
  return d.time.flatMap((date, n) => {
    const [code, high, low] = [d.weather_code?.[n], d.temperature_2m_max?.[n], d.temperature_2m_min?.[n]];
    const rain = d.precipitation_probability_max?.[n];
    return typeof date === 'string' && number(code) && number(high) && number(low)
      ? [{ date, code, high: Math.round(high), low: Math.round(low), rain: number(rain) ? rain : 0 }]
      : [];
  });
}

async function get(url: string, params: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new Error('The weather service can’t be reached. Check your connection.');
  }
  if (!res.ok) throw new Error('The weather service isn’t answering. Try again later.');
  return res.json();
}

const forecast = async (c: City) =>
  readForecast(
    await get('https://api.open-meteo.com/v1/forecast', {
      // One decimal place is about 11 km: enough for weather without giving away an address.
      latitude: c.lat.toFixed(1),
      longitude: c.lon.toFixed(1),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'auto',
      forecast_days: '7',
    }),
  );

let state: Saved | undefined;
const listeners = new Set<() => void>();

function current(): Saved {
  if (state) return state;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s?.city && Array.isArray(s.days)) return (state = s);
  } catch {}
  return (state = EMPTY);
}

function save(next: Saved) {
  state = next;
  try {
    if (next.city) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

export async function setCity(name: string) {
  const { results } = await get('https://geocoding-api.open-meteo.com/v1/search', {
    name,
    count: '1',
    language: 'en',
    format: 'json',
  });
  const found = results?.[0];
  if (!found) throw new Error(`There’s no city called “${name}” in the forecast. Try a bigger one nearby.`);
  const city = { name: found.name as string, lat: found.latitude as number, lon: found.longitude as number };
  save({ city, days: await forecast(city), at: Date.now() });
}

export const forgetCity = () => save(EMPTY);

/** Fetches again when the forecast is old. An old one stays in use while offline. */
export async function refreshWeather() {
  const { city, at } = current();
  if (!city || Date.now() - at < FRESH_MS) return;
  try {
    const days = await forecast(city);
    if (current().city === city) save({ city, days, at: Date.now() });
  } catch {}
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useWeather = () => useSyncExternalStore(subscribe, current, () => EMPTY);
