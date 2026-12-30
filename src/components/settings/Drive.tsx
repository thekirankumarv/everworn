'use client';

import { useEffect, useState } from 'react';
import { Avatar } from '@/components/account/Avatar';
import { ContinueAs } from '@/components/account/Continue';
import { CopyButton } from '@/components/ai/AskAi';
import { disconnectDrive, firstName, switchAccount, syncNow, useSync, type Account } from '@/lib/session';
import Fold from './Fold';
import s from './Settings.module.css';

type Sync = ReturnType<typeof useSync>;

const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

function summary({ account, other, expired, error }: Sync) {
  if (other) return 'Two accounts';
  if (expired) return 'Sign in again';
  if (error) return 'Needs a look';
  return account ? `Connected as ${firstName(account)}` : 'Not connected';
}

function activity({ expired, progress, busy, lastAt }: Sync) {
  if (expired) return 'Google ended your sign-in. Your changes are safe on this device.';
  if (progress) return `Copying pictures, ${progress.done} of ${progress.total}`;
  if (busy) return 'Syncing';
  return lastAt ? `Last synced at ${time.format(lastAt)}` : '';
}

function Problem({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <p className={s.bad} role="alert">
      {error}
    </p>
  );
}

function TwoAccounts({ account, other }: { account?: Account; other: Account }) {
  return (
    <>
      <p>
        This wardrobe belongs to <strong>{account?.email}</strong>, but you signed in as <strong>{other.email}</strong>.
        Nothing has been copied.
      </p>
      <div className={s.row}>
        <button className="button plain" onClick={() => void disconnectDrive()}>
          Stop syncing here
        </button>
        <button className="button plain" onClick={switchAccount}>
          Copy it to {other.email}
        </button>
      </div>
    </>
  );
}

function Connected({ account, sync }: { account: Account; sync: Sync }) {
  return (
    <>
      <div className={s.who}>
        <Avatar account={account} size={56} />
        <p>
          {account.name && <strong>{account.name}</strong>}
          <span>{account.email}</span>
        </p>
      </div>
      <p>
        Your wardrobe is kept in a hidden folder in this account’s Drive and stays the same on every device you connect.
        To get copies of your photos, save a backup.
      </p>
      <p role="status">{activity(sync)}</p>
      <Problem error={sync.error} />
      <div className={s.row}>
        {sync.expired ? (
          <ContinueAs account={account} back="/settings" />
        ) : (
          <button className="button" disabled={sync.busy} onClick={() => void syncNow()}>
            Sync now
          </button>
        )}
        <button className="button plain" onClick={() => void disconnectDrive()}>
          Disconnect Drive
        </button>
      </div>
    </>
  );
}

function NotConnected({ available, error }: { available?: boolean; error?: string }) {
  if (available === false) {
    return <p>Drive isn’t set up on this copy of Everworn yet. Your wardrobe is stored in this browser.</p>;
  }
  return (
    <>
      <p>
        Keep your wardrobe in your own Google Drive and open it on any device. It’s saved in a hidden folder, so your
        photos don’t show up among your other files.
      </p>
      <Problem error={error} />
      <a className="button" href="/api/auth/start?return=/settings">
        Connect Google Drive
      </a>
    </>
  );
}

function AiApps({ account }: { account: Account }) {
  const address = `${location.origin}/api/mcp`;
  return (
    <Fold title="Claude and ChatGPT apps" status="Open your wardrobe there">
      <p>
        Let your AI app see your wardrobe, suggest looks, sort new photos and plan trips. It can’t delete anything for
        good.
      </p>
      <ol>
        <li>Copy the address below.</li>
        <li>In your AI app’s settings, find connectors and add a custom one.</li>
        <li>Paste the address, then sign in with {account.email}.</li>
      </ol>
      <code className={s.address}>{address}</code>
      <CopyButton text={address} label="Copy the address" />
      <p className="hint">
        Changes made there appear here at the next sync. To remove access, open your Google Account’s third-party
        connections and remove Everworn.
      </p>
    </Fold>
  );
}

export default function Drive() {
  const sync = useSync();
  const { account, other, expired, error } = sync;
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then(
        (status: { available: boolean }) => setAvailable(status.available),
        () => setAvailable(undefined),
      );
  }, []);
  const trouble = !!other || expired || !!error;
  const healthy = account ? 'on' : 'off';

  return (
    <>
      <Fold
        key={trouble ? 'trouble' : 'fine'}
        title="Google Drive"
        open={trouble}
        state={trouble ? 'wrong' : healthy}
        picture={account && !trouble ? <Avatar account={account} size={28} /> : undefined}
        status={summary(sync)}
      >
        {other && <TwoAccounts account={account} other={other} />}
        {!other && account && <Connected account={account} sync={sync} />}
        {!other && !account && <NotConnected available={available} error={error} />}
      </Fold>
      {account && !other && <AiApps account={account} />}
    </>
  );
}
