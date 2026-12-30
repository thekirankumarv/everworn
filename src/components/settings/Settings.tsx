'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { Coffee } from 'lucide-react';
import Link from 'next/link';
import { db } from '@/lib/db';
import { clearSamples } from '@/lib/samples';
import Assistants from './Assistants';
import Backup from './Backup';
import Bin from './Bin';
import Drive from './Drive';
import Erase from './Erase';
import Fold from './Fold';
import s from './Settings.module.css';

const COFFEE = 'https://buymeacoffee.com/thekirankumarv';

export default function Settings() {
  const samples = useLiveQuery(() => db.items.filter((item) => !!item.sample).count(), []);

  return (
    <div className="page">
      <header>
        <h1>Settings</h1>
      </header>
      <div className={s.list}>
        <Drive />
        <Assistants />
        <Backup />
        {!!samples && (
          <Fold title="Sample pieces" status={`${samples} ${samples === 1 ? 'piece' : 'pieces'}`}>
            <p>
              {samples === 1 ? 'One sample piece is' : `${samples} sample pieces are`} here to show you around. Samples
              never go to your Drive.
            </p>
            <button className="button plain" onClick={() => void clearSamples()}>
              Remove the samples
            </button>
          </Fold>
        )}
        <Bin />
        <Fold title="Support Everworn" status="Buy me a coffee">
          <p>Everworn is free and made by one person. If it helps you get dressed, a coffee is always welcome.</p>
          <a className="button" href={COFFEE} target="_blank" rel="noreferrer">
            <Coffee size={19} aria-hidden />
            Buy me a coffee
          </a>
          <p>Opens buymeacoffee.com in a new tab.</p>
        </Fold>
        <Erase />
      </div>
      <p className={s.foot}>
        <Link href="/privacy">Privacy</Link>
      </p>
    </div>
  );
}
