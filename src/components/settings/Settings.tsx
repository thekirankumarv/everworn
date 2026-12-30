'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { Coffee } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/account/Avatar';
import { ContinueAs } from '@/components/account/Continue';
import { CopyButton } from '@/components/ai/AskAi';
import { exportBackup, importBackup, readBackup } from '@/lib/backup';
import { db, removeForGood, today } from '@/lib/db';
import { clearSamples } from '@/lib/samples';
import { deleteEverything, disconnectDrive, firstName, switchAccount, syncNow, useSync } from '@/lib/session';
import Assistants from './Assistants';
import Fold from './Fold';
import s from './Settings.module.css';

const COFFEE = 'https://buymeacoffee.com/thekirankumarv';

const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

function Drive() {
  const sync = useSync();
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    fetch('/api/auth/status').then((r) => r.json()).then((r: { available: boolean }) => setAvailable(r.available), () => setAvailable(undefined));
  }, []);
  const trouble = !!sync.other || sync.expired || !!sync.error;
  const connect = <a className="button" href="/api/auth/start?return=/settings">Connect Google Drive</a>;

  return (
    <>
      <Fold
        key={trouble ? 'trouble' : 'fine'}
        title="Google Drive"
        open={trouble}
        state={trouble ? 'wrong' : sync.account ? 'on' : 'off'}
        picture={sync.account && !trouble ? <Avatar account={sync.account} size={28} /> : undefined}
        status={sync.other ? 'Two accounts' : sync.expired ? 'Sign in again' : sync.error ? 'Needs a look' : sync.account ? `Connected as ${firstName(sync.account)}` : 'Not connected'}
      >
        {sync.other ? (
          <>
            <p>This wardrobe belongs to <strong>{sync.account?.email}</strong>, but you signed in as <strong>{sync.other.email}</strong>. Nothing has been copied.</p>
            <div className={s.row}>
              <button className="button plain" onClick={() => void disconnectDrive()}>Stop syncing here</button>
              <button className="button plain" onClick={switchAccount}>Copy it to {sync.other.email}</button>
            </div>
          </>
        ) : sync.account ? (
          <>
            <div className={s.who}>
              <Avatar account={sync.account} size={56} />
              <p>{sync.account.name && <strong>{sync.account.name}</strong>}<span>{sync.account.email}</span></p>
            </div>
            <p>Your wardrobe is kept in a hidden folder in this account’s Drive and stays the same on every device you connect. To get copies of your photos, save a backup.</p>
            <p role="status">
              {sync.expired ? 'Google ended your sign-in. Your changes are safe on this device.' : sync.progress ? `Copying pictures, ${sync.progress.done} of ${sync.progress.total}` : sync.busy ? 'Syncing' : sync.lastAt ? `Last synced at ${time.format(sync.lastAt)}` : ''}
            </p>
            {sync.error && <p className={s.bad} role="alert">{sync.error}</p>}
            <div className={s.row}>
              {sync.expired ? <ContinueAs account={sync.account} back="/settings" /> : <button className="button" disabled={sync.busy} onClick={() => void syncNow()}>Sync now</button>}
              <button className="button plain" onClick={() => void disconnectDrive()}>Disconnect Drive</button>
            </div>
          </>
        ) : available === false ? (
          <p>Drive isn’t set up on this copy of Everworn yet. Your wardrobe is stored in this browser.</p>
        ) : (
          <>
            <p>Keep your wardrobe in your own Google Drive and open it on any device. It’s saved in a hidden folder, so your photos don’t show up among your other files.</p>
            {sync.error && <p className={s.bad} role="alert">{sync.error}</p>}
            {connect}
          </>
        )}
      </Fold>
      {sync.account && !sync.other && (
        <Fold title="Claude and ChatGPT apps" status="Open your wardrobe there">
          <p>Let your AI app see your wardrobe, suggest looks, sort new photos and plan trips. It can’t delete anything for good.</p>
          <ol>
            <li>Copy the address below.</li>
            <li>In your AI app’s settings, find connectors and add a custom one.</li>
            <li>Paste the address, then sign in with {sync.account.email}.</li>
          </ol>
          <code className={s.address}>{location.origin}/api/mcp</code>
          <CopyButton text={`${location.origin}/api/mcp`} label="Copy the address" />
          <p className="hint">Changes made there appear here at the next sync. To remove access, open your Google Account’s third-party connections and remove Everworn.</p>
        </Fold>
      )}
    </>
  );
}

function Erase() {
  const { account } = useSync();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const erase = async () => {
    try {
      await deleteEverything();
      setAsking(false);
      setNote('Everything is deleted.');
    } catch (e) {
      setNote(`${(e as Error).message} Nothing was deleted.`);
    }
  };
  return (
    <Fold title="Delete everything" status={account ? 'This device and your Drive' : 'This device'}>
      <p>{account ? 'Erases your wardrobe on this device and the hidden copy in your Drive, for good. It doesn’t go to the Drive bin, so save a backup first if you might want it. Disconnect your other devices too, or they will copy it back.' : 'Erases every piece, photo, look and trip on this device.'}</p>
      {asking ? <div className={s.row}><button className="button danger" onClick={erase}>Yes, delete everything</button><button className="button plain" onClick={() => setAsking(false)}>Keep it</button></div> : <button className="button danger" onClick={() => setAsking(true)}>Delete everything</button>}
      {note && <p role="status">{note}</p>}
    </Fold>
  );
}

export default function Settings() {
  const [backup, setBackup] = useState('');
  const [emptying, setEmptying] = useState(false);
  const samples = useLiveQuery(() => db.items.filter((i) => !!i.sample).count(), []);
  const file = useRef<HTMLInputElement>(null);
  const bin = useLiveQuery(() => db.items.filter((i) => !!i.deletedAt).toArray(), []);

  const download = async () => {
    const url = URL.createObjectURL(await exportBackup());
    Object.assign(document.createElement('a'), { href: url, download: `everworn-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setBackup('Backup saved to your downloads.');
  };

  const restore = async (f?: File) => {
    if (!f) return;
    try {
      const n = await importBackup(readBackup(await f.text()));
      setBackup(`${n} ${n === 1 ? 'piece' : 'pieces'} restored.`);
    } catch (e) {
      setBackup((e as Error).message);
    }
  };

  const empty = async () => {
    const ids = (bin ?? []).map((i) => i.id);
    await removeForGood('items', ids);
    setEmptying(false);
  };

  return (
    <div className="page">
      <header><h1>Settings</h1></header>
      <div className={s.list}>
        <Drive />
        <Assistants />
        <Fold title="Backup" status="Save or restore a file">
          <p>A backup is one file with every piece and photo. Save one before you change phones or clear your browser.</p>
          <div className={s.row}>
            <button className="button" onClick={download}>Save a backup</button>
            <button className="button plain" onClick={() => file.current?.click()}>Restore from a file</button>
          </div>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} />
          {backup && <p role="status">{backup}</p>}
        </Fold>
        {!!samples && (
          <Fold title="Sample pieces" status={`${samples} pieces`}>
            <p>{samples} sample pieces are here to show you around. They never go to your Drive.</p>
            <button className="button plain" onClick={() => void clearSamples()}>Remove the samples</button>
          </Fold>
        )}
        <Fold title="Bin" status={bin?.length ? `${bin.length} ${bin.length === 1 ? 'piece' : 'pieces'}` : 'Empty'}>
          {bin?.length ? (
            <>
              <ul className={s.bin}>{bin.map((i) => <li key={i.id}><span>{i.name}</span><button className="chip" onClick={() => db.items.update(i.id, { deletedAt: undefined })}>Put back</button></li>)}</ul>
              {emptying ? (
                <div className={s.row}><button className="button danger" onClick={empty}>Delete {bin.length} for good</button><button className="button plain" onClick={() => setEmptying(false)}>Keep them</button></div>
              ) : <button className="button plain" onClick={() => setEmptying(true)}>Empty the bin</button>}
            </>
          ) : <p>The bin is empty. Pieces you remove wait here until you empty it.</p>}
        </Fold>
        <Fold title="Support Everworn" status="Buy me a coffee">
          <p>Everworn is free and made by one person. If it helps you get dressed, a coffee is always welcome.</p>
          <a className="button" href={COFFEE} target="_blank" rel="noreferrer"><Coffee size={19} aria-hidden />Buy me a coffee</a>
          <p>Opens buymeacoffee.com in a new tab.</p>
        </Fold>
        <Erase />
      </div>
      <p className={s.foot}><Link href="/privacy">Privacy</Link></p>
    </div>
  );
}
