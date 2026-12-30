'use client';

import { Heart, Search, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { RailState } from '@/components/scene/Rail';
import { useImages, useItems, useMedia } from '@/lib/hooks';
import { clearSamples } from '@/lib/samples';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '@/lib/types';
import { search } from '@/lib/wardrobe';
import PieceCard from './PieceCard';
import s from './Wardrobe.module.css';

const Rail = dynamic(() => import('@/components/scene/Rail').catch(() => ({ default: () => null })), { ssr: false });
const HANGS: Category[] = ['top', 'dress', 'outerwear', 'bottom'];

export default function Wardrobe() {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const items = useItems();
  const images = useImages(items);
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>();
  const [favourites, setFavourites] = useState(false);
  const [focus, setFocus] = useState(0);
  const [visible, setVisible] = useState(true);
  const stage = useRef<HTMLDivElement>(null);
  const state = useRef<RailState>({ at: 0, speed: 0, target: null, dragging: false });
  const drag = useRef({ x: 0, t: 0, moved: 0, id: -1 });

  const hanging = useMemo(() => (items ?? []).filter((i) => HANGS.includes(i.category)).slice(0, 24), [items]);
  const found = useMemo(
    () => search(items ?? [], { query, category, favourites }) as NonNullable<typeof items>,
    [items, query, category, favourites],
  );
  const used = useMemo(() => CATEGORIES.filter((c) => items?.some((i) => i.category === c)), [items]);
  const current = hanging[Math.min(focus, hanging.length - 1)];

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (hanging.length && state.current.at === 0 && state.current.target === null)
      state.current.target = Math.min(2, hanging.length - 1);
  }, [hanging.length]);

  const goTo = useCallback(
    (i: number) => {
      state.current.target = Math.max(0, Math.min(hanging.length - 1, i));
    },
    [hanging.length],
  );
  const open = (id: string) => startTransition(() => router.push(`/piece?id=${id}`));
  const perItem = () => Math.max(110, (stage.current?.clientWidth ?? 800) * 0.16);

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { x: e.clientX, t: performance.now(), moved: 0, id: e.pointerId };
    state.current.dragging = true;
    state.current.target = null;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    const now = performance.now();
    const step = (d.x - e.clientX) / perItem();
    const r = state.current;
    const over = r.at < 0 || r.at > hanging.length - 1;
    r.at += step * (over ? 0.35 : 1);
    r.speed = r.speed * 0.6 + (step / Math.max(0.004, (now - d.t) / 1000)) * 0.4;
    drag.current = { ...d, x: e.clientX, t: now, moved: d.moved + Math.abs(d.x - e.clientX) };
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    drag.current = { ...d, id: -1 };
    const r = state.current;
    r.dragging = false;
    if (performance.now() - d.t > 90) r.speed = 0;
    if (d.moved > 6 || e.type === 'pointercancel') return;
    const box = stage.current!.getBoundingClientRect();
    const off = (e.clientX - box.left) / box.width - 0.5;
    if (Math.abs(off) < Math.min(0.32, 170 / box.width)) {
      if (current) open(current.id);
    } else goTo(Math.round(r.at) + Math.sign(off));
  };

  const hasSamples = items?.some((i) => i.sample);

  return (
    <div style={{ '--c': current?.colour ?? '#8fa9c4' } as React.CSSProperties}>
      <section
        ref={stage}
        className={s.stage}
        tabIndex={0}
        aria-label="Clothes rail. Use the left and right arrow keys to browse and Enter to open."
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'ArrowRight') goTo((state.current.target ?? focus) + 1);
          else if (e.key === 'ArrowLeft') goTo((state.current.target ?? focus) - 1);
          else if (e.key === 'Enter' && current) open(current.id);
          else return;
          e.preventDefault();
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className={s.canvas}>
          {hanging.length > 0 && (
            <Rail items={hanging} images={images} state={state} onFocus={setFocus} active={visible} calm={calm} />
          )}
        </div>
        {current && (
          <div className={s.caption} key={current.id} aria-live="polite">
            <h1>{current.name}</h1>
            <div className={s.acts}>
              {!current.unsorted && (
                <button className="button plain" onClick={() => router.push(`/style?with=${current.id}`)}>
                  Style it
                </button>
              )}
              <button className="button" onClick={() => open(current.id)}>
                Take it off the rail
              </button>
            </div>
          </div>
        )}
        {items && !hanging.length && (
          <div className={s.empty}>
            <h1>Your rail is empty</h1>
            <button className="button" onClick={() => router.push('/add')}>
              Add your first piece
            </button>
          </div>
        )}
      </section>

      <section className={s.all} aria-label="Everything you own">
        <div className={s.bar}>
          <label className={s.search}>
            <Search size={20} aria-hidden />
            <span className="sr">Search your wardrobe</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, colour, fabric or occasion"
              enterKeyHint="search"
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear search">
                <X size={18} />
              </button>
            )}
          </label>
          <div className={s.filters}>
            <button
              className="chip"
              aria-pressed={!category && !favourites}
              onClick={() => {
                setCategory(undefined);
                setFavourites(false);
              }}
            >
              All {items?.length ?? ''}
            </button>
            <button className={`chip ${s.fav}`} aria-pressed={favourites} onClick={() => setFavourites(!favourites)}>
              <Heart size={16} aria-hidden /> Favourites
            </button>
            {used.map((c) => (
              <button
                key={c}
                className="chip"
                aria-pressed={category === c}
                onClick={() => setCategory(category === c ? undefined : c)}
              >
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
        </div>
        {hasSamples && (
          <p className={s.samples}>
            These are sample pieces so you can try things out.{' '}
            <button onClick={clearSamples}>Remove the samples</button>
          </p>
        )}
        <ul className={s.grid}>
          {found.map((i) => (
            <PieceCard key={i.id} item={i} src={images.get(i.id)} morph />
          ))}
        </ul>
        {items && items.length > 0 && !found.length && (
          <p className={s.none}>Nothing matches. Try a colour like “navy”, or clear the filters.</p>
        )}
      </section>
    </div>
  );
}
