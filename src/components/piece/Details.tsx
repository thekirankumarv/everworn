'use client';

import { useState, type FormEvent } from 'react';
import { CATEGORIES, CATEGORY_LABEL, OCCASIONS, SEASONS, type Item } from '@/lib/types';
import { suggestName } from '@/lib/wardrobe';
import s from './Details.module.css';

export type DetailValue = Pick<
  Item,
  'name' | 'category' | 'kind' | 'colour' | 'pattern' | 'fabric' | 'seasons' | 'occasions' | 'price'
>;
export type Draft = Omit<DetailValue, 'category'> & { category?: DetailValue['category'] };

const KIND_NAME = {
  top: 'top',
  bottom: 'bottoms',
  dress: 'dress',
  outerwear: 'jacket',
  shoes: 'shoes',
  bag: 'bag',
  jewellery: 'jewellery',
  accessory: 'accessory',
} as const;

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];

interface TextFieldProps {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}

function TextField({ label, value, placeholder, onChange }: TextFieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} placeholder={placeholder} maxLength={40} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

interface TagsProps<T extends string> {
  legend: string;
  options: readonly T[];
  chosen: T[];
  onChange: (chosen: T[]) => void;
}

function Tags<T extends string>({ legend, options, chosen, onChange }: TagsProps<T>) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="chips">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={`chip ${s.word}`}
            aria-pressed={chosen.includes(option)}
            onClick={() => onChange(toggle(chosen, option))}
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

interface Props {
  value: Draft;
  save: string;
  busy?: boolean;
  onSave: (value: DetailValue) => void;
  onCancel?: () => void;
}

export default function Details({ value, save, busy, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState<Draft>(value);
  const set = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));
  const defaultKind = draft.category ? KIND_NAME[draft.category] : 'piece';
  const suggestion = suggestName({ ...draft, kind: draft.kind || defaultKind });
  const ready = !!draft.category && draft.seasons.length > 0 && draft.occasions.length > 0;

  const setPrice = (typed: string) => {
    const digits = typed.replace(/\D/g, '').slice(0, 9);
    set({ price: digits ? Number(digits) : undefined });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { name, category, kind, colour, pattern, fabric, seasons, occasions, price } = draft;
    if (!category) return;
    onSave({
      name: name.trim() || suggestion,
      category,
      kind: kind.trim().toLowerCase() || KIND_NAME[category],
      colour,
      pattern: pattern.trim() || 'plain',
      fabric: fabric.trim(),
      seasons,
      occasions,
      price,
    });
  };

  return (
    <form className={s.form} onSubmit={submit}>
      <div>
        <label className="field">
          <span>Name</span>
          <input
            value={draft.name}
            placeholder={suggestion}
            maxLength={80}
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        {draft.name && draft.name !== suggestion && (
          <button type="button" className={s.suggest} onClick={() => set({ name: suggestion })}>
            Use “{suggestion}”
          </button>
        )}
      </div>
      <fieldset>
        <legend>What is it?</legend>
        <div className="chips">
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              className="chip"
              aria-pressed={draft.category === category}
              onClick={() => set({ category })}
            >
              {CATEGORY_LABEL[category]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className={s.pair}>
        <TextField
          label="Type"
          value={draft.kind}
          placeholder="Shirt, kurta, boots"
          onChange={(kind) => set({ kind })}
        />
        <TextField
          label="Fabric"
          value={draft.fabric}
          placeholder="Cotton, linen, silk"
          onChange={(fabric) => set({ fabric })}
        />
        <TextField
          label="Pattern"
          value={draft.pattern}
          placeholder="Plain, striped, floral"
          onChange={(pattern) => set({ pattern })}
        />
        <label className="field">
          <span>Price paid</span>
          <input
            inputMode="numeric"
            value={draft.price ?? ''}
            placeholder="Optional"
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      <label className={s.colour}>
        <input type="color" value={draft.colour} onChange={(e) => set({ colour: e.target.value })} />
        <span>Main colour</span>
      </label>
      <Tags
        legend="When do you wear it?"
        options={OCCASIONS}
        chosen={draft.occasions}
        onChange={(occasions) => set({ occasions })}
      />
      <Tags legend="Which seasons?" options={SEASONS} chosen={draft.seasons} onChange={(seasons) => set({ seasons })} />
      {!ready && (
        <p className="hint">
          {draft.category
            ? 'Pick at least one occasion and one season so outfits can use this piece.'
            : 'Choose what it is to continue.'}
        </p>
      )}
      <div className={s.end}>
        <button className="button" disabled={!ready || busy}>
          {save}
        </button>
        {onCancel && (
          <button type="button" className="button plain" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
