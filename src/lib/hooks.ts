'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { db, today, unpack, type Photo, type StoredItem } from './db';
import { seedSamples } from './samples';
import { isActive } from './wardrobe';

// Kept between screens so a page can draw its pieces in the first frame, which shared-element transitions need.
let lastItems: StoredItem[] | undefined;

/** Every item in the wardrobe, newest first; undefined while loading. */
export function useItems() {
  useEffect(() => void seedSamples(), []);
  return useLiveQuery(async () => {
    if (!(await db.meta.get('seeded'))) return undefined;
    return (lastItems = (await db.items.orderBy('createdAt').reverse().toArray()).filter(isActive));
  }, [], lastItems);
}

const urls = new Map<string, { size: number; url: string }>();
const urlFor = (p: Photo) => {
  const size = p.cutout.bytes.byteLength;
  const old = urls.get(p.id);
  if (old?.size === size) return old.url;
  if (old) URL.revokeObjectURL(old.url);
  const url = URL.createObjectURL(unpack(p.cutout));
  urls.set(p.id, { size, url });
  return url;
};

/** Cut-out image address for each item id. */
export function useImages(items: StoredItem[] | undefined) {
  const own = useMemo(() => (items ?? []).filter((i) => !i.sample).map((i) => i.id), [items]);
  const photos = useLiveQuery(() => db.photos.bulkGet(own), [own.join()]);
  return useMemo(() => {
    const map = new Map<string, string>();
    items?.forEach((i) => i.sample && map.set(i.id, `${i.sample}?v=${process.env.SAMPLES}`));
    own.forEach((id) => urls.has(id) && map.set(id, urls.get(id)!.url));
    photos?.forEach((p) => p && map.set(p.id, urlFor(p)));
    return map;
  }, [items, own, photos]);
}

const subscribe = (query: string) => (cb: () => void) => {
  const m = matchMedia(query);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

export const useMedia = (query: string) => useSyncExternalStore(useMemo(() => subscribe(query), [query]), () => matchMedia(query).matches, () => false);

export const toggleFavourite = (i: StoredItem) => db.items.update(i.id, { favourite: !i.favourite });
export const toggleLaundry = (i: StoredItem) => db.items.update(i.id, { inLaundry: !i.inLaundry });
/** Records a wear for each piece on one day, keeping the dates in order. */
export const markWorn = (ids: string[], day: string) =>
  db.items.where('id').anyOf(ids).modify((i) => { if (!i.worn.includes(day)) i.worn = [...i.worn, day].sort(); });
export const unmarkWorn = (ids: string[], day: string) => db.items.where('id').anyOf(ids).modify((i) => { i.worn = i.worn.filter((w) => w !== day); });
export const wornToday = (i: StoredItem) => {
  const d = today();
  return db.items.update(i.id, { worn: i.worn.includes(d) ? i.worn.filter((w) => w !== d) : [...i.worn, d].sort() });
};
