'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, removeForGood } from '@/lib/db';
import Fold from './Fold';
import s from './Settings.module.css';

export default function Bin() {
  const [emptying, setEmptying] = useState(false);
  const pieces = useLiveQuery(() => db.items.filter((item) => !!item.deletedAt).toArray(), []) ?? [];

  if (!pieces.length) {
    return (
      <Fold title="Bin" status="Empty">
        <p>The bin is empty. Pieces you remove wait here until you empty it.</p>
      </Fold>
    );
  }

  const empty = async () => {
    await removeForGood(
      'items',
      pieces.map((item) => item.id),
    );
    setEmptying(false);
  };

  return (
    <Fold title="Bin" status={`${pieces.length} ${pieces.length === 1 ? 'piece' : 'pieces'}`}>
      <ul className={s.bin}>
        {pieces.map((item) => (
          <li key={item.id}>
            <span>{item.name}</span>
            <button className="chip" onClick={() => db.items.update(item.id, { deletedAt: undefined })}>
              Put back
            </button>
          </li>
        ))}
      </ul>
      {emptying ? (
        <div className={s.row}>
          <button className="button danger" onClick={empty}>
            Delete {pieces.length} for good
          </button>
          <button className="button plain" onClick={() => setEmptying(false)}>
            Keep them
          </button>
        </div>
      ) : (
        <button className="button plain" onClick={() => setEmptying(true)}>
          Empty the bin
        </button>
      )}
    </Fold>
  );
}
