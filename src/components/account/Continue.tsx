'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { firstName, useSync, type Account } from '@/lib/session';
import { Avatar } from './Avatar';
import s from './Account.module.css';

const signInUrl = (back: string, choose = false) =>
  `/api/auth/start?${new URLSearchParams({ return: back, ...(choose && { choose: '1' }) })}`;

export function ContinueAs({ account, back }: { account: Account; back: string }) {
  return (
    <>
      <a className={`button ${s.go}`} href={signInUrl(back)}>
        <Avatar account={account} size={32} />
        Continue as {firstName(account)}
      </a>
      <a className="button plain" href={signInUrl(back, true)}>
        Use another account
      </a>
    </>
  );
}

export function SignInBar() {
  const { account, expired, other } = useSync();
  const [later, setLater] = useState(false);
  const path = usePathname();
  const query = useSearchParams().toString();
  if (!account || !expired || other || later || path === '/settings') return null;
  return (
    <aside className={s.bar} aria-label="Google sign-in">
      <p>
        Google ended your sign-in. Your changes are safe on this device and will be saved to Drive when you continue.
      </p>
      <div>
        <a className={`button ${s.go}`} href={signInUrl(query ? `${path}?${query}` : path)}>
          <Avatar account={account} size={32} />
          Continue as {firstName(account)}
        </a>
        <button className="button plain" onClick={() => setLater(true)}>
          Later
        </button>
      </div>
    </aside>
  );
}
