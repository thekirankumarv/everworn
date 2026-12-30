'use client';

import { useState } from 'react';
import { deleteEverything, useSync } from '@/lib/session';
import Fold from './Fold';
import s from './Settings.module.css';

const LOCAL_ONLY = 'Erases every piece, photo, look and trip on this device.';
const WITH_DRIVE =
  'Erases your wardrobe on this device and the hidden copy in your Drive, for good. It doesn’t go to the Drive bin, so save a backup first if you might want it. Disconnect your other devices too, or they will copy it back.';

export default function Erase() {
  const { account } = useSync();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');

  const erase = async () => {
    try {
      await deleteEverything();
      setAsking(false);
      setNote('Everything is deleted.');
    } catch (e) {
      setNote(`${(e as Error).message} Not everything was deleted. Try again.`);
    }
  };

  return (
    <Fold title="Delete everything" status={account ? 'This device and your Drive' : 'This device'}>
      <p>{account ? WITH_DRIVE : LOCAL_ONLY}</p>
      {asking ? (
        <div className={s.row}>
          <button className="button danger" onClick={erase}>
            Yes, delete everything
          </button>
          <button className="button plain" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </div>
      ) : (
        <button className="button danger" onClick={() => setAsking(true)}>
          Delete everything
        </button>
      )}
      {note && <p role="status">{note}</p>}
    </Fold>
  );
}
