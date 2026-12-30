import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from '@/test/storage';
import { dressFor, isWet, readForecast, sky, type DayWeather } from './weather';

const day = (p: Partial<DayWeather>): DayWeather => ({ date: '2026-12-30', code: 0, high: 28, low: 19, rain: 0, ...p });
const body = {
  daily: {
    time: ['2026-12-30', '2026-12-31'],
    weather_code: [51, 3],
    temperature_2m_max: [28.3, 29.2],
    temperature_2m_min: [19.5, 18.5],
    precipitation_probability_max: [51, null],
  },
};

describe('dressFor', () => {
  it('goes by the temperature and not the month', () => {
    expect(dressFor(day({}))).toEqual({ season: 'summer', layer: false });
    expect(dressFor(day({ high: 14, low: 5 }))).toEqual({ season: 'winter', layer: true });
  });
  it('adds a layer for a cold evening after a warm day', () => {
    expect(dressFor(day({ high: 25, low: 9 }))).toEqual({ season: 'summer', layer: true });
  });
  it('treats rain as monsoon and snow as winter', () => {
    expect(dressFor(day({ code: 63 })).season).toBe('monsoon');
    expect(dressFor(day({ rain: 80 })).season).toBe('monsoon');
    expect(dressFor(day({ code: 73, high: 21 })).season).toBe('winter');
    expect(isWet(day({ code: 86 }))).toBe(false);
  });
});

describe('forecast', () => {
  it('names the sky', () => {
    expect([0, 3, 51, 63, 75, 81, 95].map(sky)).toEqual([
      'clear',
      'cloudy',
      'drizzle',
      'rain',
      'snow',
      'showers',
      'thunderstorms',
    ]);
  });
  it('reads each day and survives a missing rain chance', () => {
    expect(readForecast(body)).toEqual([
      { date: '2026-12-30', code: 51, high: 28, low: 20, rain: 51 },
      { date: '2026-12-31', code: 3, high: 29, low: 19, rain: 0 },
    ]);
  });
  it('refuses a reply it does not understand', () => {
    expect(() => readForecast({ error: true })).toThrow('couldn’t be read');
    expect(() => readForecast(null)).toThrow();
  });
});

describe('city', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', fakeStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  const answer = (...bodies: unknown[]) => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return Response.json(bodies[urls.length - 1]);
    });
    return urls;
  };

  it('remembers the city and sends only a rough location', async () => {
    const urls = answer({ results: [{ name: 'Bengaluru', latitude: 12.97194, longitude: 77.59369 }] }, body);
    const { setCity } = await import('./weather');
    await setCity('bangalore');
    expect(urls[1]).toContain('latitude=13.0&longitude=77.6');
    expect(JSON.parse(localStorage.getItem('everworn.weather')!)).toMatchObject({ city: { name: 'Bengaluru' } });
  });
  it('explains an unknown city and keeps nothing', async () => {
    answer({});
    const { setCity } = await import('./weather');
    await expect(setCity('Zzyzx')).rejects.toThrow('no city called “Zzyzx”');
    expect(localStorage.getItem('everworn.weather')).toBeNull();
  });
  it('forgets the city', async () => {
    answer({ results: [{ name: 'Pune', latitude: 18.5, longitude: 73.8 }] }, body);
    const { forgetCity, setCity } = await import('./weather');
    await setCity('Pune');
    forgetCity();
    expect(localStorage.getItem('everworn.weather')).toBeNull();
  });
});
