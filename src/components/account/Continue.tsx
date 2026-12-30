'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { firstName, useSync, type Account } from '@/lib/session';
import { Avatar } from './Avatar';
import s from './Account.module.css';

const start = (back: string, choose = false) => `/api/auth/start?${new URLSearchParams({ return: back, ...(choose && { choose: '1' }) })}`;

/** Signs back in to the same Google account, or offers another one. */
export function ContinueAs({ account, back }: { account: Account; back: string }) {
  return (
    <>
      <a className={`button ${s.go}`} href={start(back)}><Avatar account={account} size={32} />Continue as {firstName(account)}</a>
      <a className="button plain" href={start(back, true)}>Use another account</a>
    </>
  );
}

/** Shown on every page when Google has ended the sign-in. */
export function SignInBar() {
  const { account, expired, other } = useSync();
  const [later, setLater] = useState(false);
  const path = usePathname();
  const query = useSearchParams().toString();
  if (!account || !expired || other || later || path === '/settings') return null;
  return (
    <aside className={s.bar} aria-label="Google sign-in">
      <p>Google ended your sign-in. Your changes are safe on this device and will be saved to Drive when you continue.</p>
      <div>
        <a className={`button ${s.go}`} href={start(query ? `${path}?${query}` : path)}><Avatar account={account} size={32} />Continue as {firstName(account)}</a>
        <button className="button plain" onClick={() => setLater(true)}>Later</button>
      </div>
    </aside>
  );
}
