'use client';

import { Bookmark } from 'lucide-react';
import { useState } from 'react';
import LookBoard from '@/components/look/LookBoard';
import type { Brief } from '@/lib/brief';
import type { StoredItem } from '@/lib/db';
import { reason } from '@/lib/match';
import { swaps } from '@/lib/stylist';
import s from './StyleMe.module.css';

interface Props {
  itemIds: string[];
  why?: string;
  items: StoredItem[];
  images: Map<string, string>;
  brief: Brief;
  action: string;
  actionDone: string;
  onUse: (itemIds: string[]) => Promise<void>;
  onSave: (itemIds: string[]) => Promise<void>;
}

export default function LookCard({ itemIds, why, items, images, brief, action, actionDone, onUse, onSave }: Props) {
  const [ids, setIds] = useState(itemIds);
  const [pickedId, setPickedId] = useState<string>();
  const [usedKey, setUsedKey] = useState<string>();
  const [savedKey, setSavedKey] = useState<string>();

  const pieces = ids.map((id) => items.find((i) => i.id === id)).filter((i): i is StoredItem => !!i);
  const picked = pieces.find((i) => i.id === pickedId);
  const options = picked ? swaps(items, ids, picked.id, brief).slice(0, 6) : [];
  const key = ids.join();
  const used = usedKey === `${action}:${key}`;
  const saved = savedKey === key;

  const swap = (from: string, to: string) => {
    setIds(ids.map((id) => (id === from ? to : id)));
    setPickedId(to);
  };

  return (
    <li>
      <LookBoard
        items={pieces}
        images={images}
        picked={picked?.id}
        onPick={(i) => setPickedId(picked?.id === i.id ? undefined : i.id)}
      />
      {picked ? (
        <div className={s.swap}>
          <p>
            {options.length
              ? `Swap the ${picked.kind} for`
              : `Nothing else you own can replace the ${picked.kind} here.`}
          </p>
          <div>
            {options.map((option) => (
              <button key={option.id} aria-label={option.name} onClick={() => swap(picked.id, option.id)}>
                <img src={images.get(option.id)} alt="" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={s.names}>
          <p>{why ?? reason(pieces)}</p>
          <small>{pieces.map((p) => p.name).join(', ')}</small>
        </div>
      )}
      <div className={s.acts}>
        <button
          className="button"
          disabled={used}
          onClick={async () => {
            await onUse(ids);
            setUsedKey(`${action}:${key}`);
          }}
        >
          {used ? actionDone : action}
        </button>
        <button
          className="button plain"
          disabled={saved}
          onClick={async () => {
            await onSave(ids);
            setSavedKey(key);
          }}
        >
          <Bookmark size={18} aria-hidden />
          {saved ? 'Saved' : 'Save look'}
        </button>
      </div>
    </li>
  );
}
