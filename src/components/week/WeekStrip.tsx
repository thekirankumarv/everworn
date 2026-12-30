'use client';

import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  MapPin,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { forgetCity, refreshWeather, setCity, sky, useWeather } from '@/lib/weather';
import s from './WeekStrip.module.css';

const ICONS: Record<string, LucideIcon> = {
  clear: Sun,
  'partly cloudy': CloudSun,
  cloudy: Cloud,
  foggy: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  showers: CloudRain,
  snow: CloudSnow,
  'snow showers': CloudSnow,
  thunderstorms: CloudLightning,
};
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00Z`));
export const dayName = (date: string) => format(date, { weekday: 'long' });

function CityForm() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await setCity(name.trim());
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className={s.city} onSubmit={submit}>
      <label>
        <MapPin size={18} aria-hidden />
        <span className="sr">Your city</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add your city for the weather"
          autoComplete="address-level2"
          enterKeyHint="go"
          maxLength={60}
        />
      </label>
      {name.trim() && (
        <button className="button" disabled={busy}>
          {busy ? 'Looking' : 'Use it'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

interface Props {
  dates: string[];
  day: string;
  planned: ReadonlySet<string>;
  onDay: (date: string) => void;
}

export default function WeekStrip({ dates, day, planned, onDay }: Props) {
  const { city, days } = useWeather();
  useEffect(() => void refreshWeather(), []);
  const byDate = new Map(days.map((d) => [d.date, d]));

  return (
    <section className={s.week} aria-label="This week">
      <div className={s.days} role="group" aria-label="Day">
        {dates.map((date, n) => {
          const w = byDate.get(date);
          const Icon = w && ICONS[sky(w.code)];
          const label = [n ? dayName(date) : 'Today', w && `${w.high}°, ${sky(w.code)}`, planned.has(date) && 'planned']
            .filter(Boolean)
            .join(', ');
          return (
            <button key={date} aria-pressed={date === day} aria-label={label} onClick={() => onDay(date)}>
              <span>{n ? format(date, { weekday: 'short' }) : 'Today'}</span>
              {Icon ? <Icon size={26} strokeWidth={1.7} aria-hidden /> : <b>{Number(date.slice(8))}</b>}
              {w && <b>{w.high}°</b>}
              {planned.has(date) && <i />}
            </button>
          );
        })}
      </div>
      {city ? (
        <p className={s.place}>
          <MapPin size={16} aria-hidden />
          {city.name}
          <button onClick={forgetCity}>Change</button>
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Weather by Open-Meteo
          </a>
        </p>
      ) : (
        <CityForm />
      )}
    </section>
  );
}
