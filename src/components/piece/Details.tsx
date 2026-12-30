'use client';

import { useState } from 'react';
import { CATEGORIES, CATEGORY_LABEL, OCCASIONS, SEASONS, type Item } from '@/lib/types';
import { suggestName } from '@/lib/wardrobe';
import s from './Details.module.css';

export type DetailValue = Pick<Item, 'name' | 'category' | 'kind' | 'colour' | 'pattern' | 'fabric' | 'seasons' | 'occasions' | 'price'>;
export type Draft = Omit<DetailValue, 'category'> & { category?: DetailValue['category'] };

const SINGLE = { top: 'top', bottom: 'bottoms', dress: 'dress', outerwear: 'jacket', shoes: 'shoes', bag: 'bag', jewellery: 'jewellery', accessory: 'accessory' } as const;

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function Details({ value, save, busy, onSave, onCancel }: { value: Draft; save: string; busy?: boolean; onSave: (v: DetailValue) => void; onCancel?: () => void }) {
  const [v, setV] = useState<Draft>(value);
  const set = (p: Partial<Draft>) => setV((o) => ({ ...o, ...p }));
  const suggestion = suggestName({ ...v, kind: v.kind || (v.category ? SINGLE[v.category] : 'piece') });
  const ready = !!v.category && v.seasons.length > 0 && v.occasions.length > 0;

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.category) return;
        const { name, category, kind, colour, pattern, fabric, seasons, occasions, price } = v;
        onSave({ name: name.trim() || suggestion, category, kind: kind.trim().toLowerCase() || SINGLE[category], colour, pattern: pattern.trim() || 'plain', fabric: fabric.trim(), seasons, occasions, price });
      }}
    >
      <div>
        <label className="field">
          <span>Name</span>
          <input value={v.name} placeholder={suggestion} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
        </label>
        {v.name && v.name !== suggestion && <button type="button" className={s.suggest} onClick={() => set({ name: suggestion })}>Use “{suggestion}”</button>}
      </div>
      <fieldset>
        <legend>What is it?</legend>
        <div className="chips">{CATEGORIES.map((c) => <button key={c} type="button" className="chip" aria-pressed={v.category === c} onClick={() => set({ category: c })}>{CATEGORY_LABEL[c]}</button>)}</div>
      </fieldset>
      <div className={s.pair}>
        <label className="field"><span>Type</span><input value={v.kind} placeholder="Shirt, kurta, boots" maxLength={40} onChange={(e) => set({ kind: e.target.value })} /></label>
        <label className="field"><span>Fabric</span><input value={v.fabric} placeholder="Cotton, linen, silk" maxLength={40} onChange={(e) => set({ fabric: e.target.value })} /></label>
        <label className="field"><span>Pattern</span><input value={v.pattern} placeholder="Plain, striped, floral" maxLength={40} onChange={(e) => set({ pattern: e.target.value })} /></label>
        <label className="field"><span>Price paid</span><input inputMode="numeric" value={v.price ?? ''} placeholder="Optional" onChange={(e) => { const n = e.target.value.replace(/\D/g, '').slice(0, 9); set({ price: n ? Number(n) : undefined }); }} /></label>
      </div>
      <label className={s.colour}><input type="color" value={v.colour} onChange={(e) => set({ colour: e.target.value })} /><span>Main colour</span></label>
      <fieldset>
        <legend>When do you wear it?</legend>
        <div className="chips">{OCCASIONS.map((o) => <button key={o} type="button" className={`chip ${s.word}`} aria-pressed={v.occasions.includes(o)} onClick={() => set({ occasions: toggle(v.occasions, o) })}>{o}</button>)}</div>
      </fieldset>
      <fieldset>
        <legend>Which seasons?</legend>
        <div className="chips">{SEASONS.map((o) => <button key={o} type="button" className={`chip ${s.word}`} aria-pressed={v.seasons.includes(o)} onClick={() => set({ seasons: toggle(v.seasons, o) })}>{o}</button>)}</div>
      </fieldset>
      {!ready && <p className="hint">{v.category ? 'Pick at least one occasion and one season so outfits can use this piece.' : 'Choose what it is to continue.'}</p>}
      <div className={s.end}>
        <button className="button" disabled={!ready || busy}>{save}</button>
        {onCancel && <button type="button" className="button plain" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
