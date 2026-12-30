'use client';

import { useState } from 'react';
import { firstName, type Account } from '@/lib/session';
import s from './Account.module.css';

/** The Google profile picture, or an initial when there isn't one or it can't load. */
export function Avatar({ account, size }: { account: Account; size: number }) {
  const [broken, setBroken] = useState<string>();
  const { picture } = account;
  const box = { width: size, height: size, fontSize: size * 0.45 };

  if (!picture || broken === picture) {
    return (
      <span className={s.avatar} style={box} aria-hidden>
        {firstName(account)[0]?.toUpperCase()}
      </span>
    );
  }
  const onError = () => setBroken(picture);
  return <img className={s.avatar} style={box} src={picture} alt="" referrerPolicy="no-referrer" onError={onError} />;
}
