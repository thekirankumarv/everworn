'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { exportBackup, importBackup, readBackup } from '@/lib/backup';
import { today } from '@/lib/db';
import Fold from './Fold';
import s from './Settings.module.css';

export default function Backup() {
  const [note, setNote] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  const download = async () => {
    const url = URL.createObjectURL(await exportBackup());
    Object.assign(document.createElement('a'), { href: url, download: `everworn-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setNote('Backup saved to your downloads.');
  };

  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const count = await importBackup(readBackup(await file.text()));
      setNote(`${count} ${count === 1 ? 'piece' : 'pieces'} restored.`);
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    void restore(e.target.files?.[0]);
    // Cleared so that picking the same file again still counts as a change.
    e.target.value = '';
  };

  return (
    <Fold title="Backup" status="Save or restore a file">
      <p>A backup is one file with every piece and photo. Save one before you change phones or clear your browser.</p>
      <div className={s.row}>
        <button className="button" onClick={download}>
          Save a backup
        </button>
        <button className="button plain" onClick={() => picker.current?.click()}>
          Restore from a file
        </button>
      </div>
      <input ref={picker} type="file" accept="application/json,.json" hidden onChange={choose} />
      {note && <p role="status">{note}</p>}
    </Fold>
  );
}
