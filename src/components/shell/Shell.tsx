'use client';

import { ChartNoAxesColumn, Luggage, Plus, Settings, Shirt, Sparkles, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Avatar } from '@/components/account/Avatar';
import { SignInBar } from '@/components/account/Continue';
import { startSync, useSync } from '@/lib/session';
import { Mark } from './Mark';
import s from './Shell.module.css';

interface Tab {
  href: string;
  label: string;
  icon: LucideIcon;
  also?: string[];
}

const TABS: Tab[] = [
  { href: '/', label: 'Wardrobe', icon: Shirt },
  { href: '/style', label: 'Style me', icon: Sparkles, also: ['/mix', '/looks', '/calendar'] },
  { href: '/trips', label: 'Trips', icon: Luggage },
  { href: '/insights', label: 'Insights', icon: ChartNoAxesColumn, also: ['/year'] },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { account, expired } = useSync();
  useEffect(() => {
    void startSync();
    if (process.env.NODE_ENV === 'production') navigator.serviceWorker?.register('/sw.js').catch(() => {});
  }, []);

  const link = ({ href, label, icon: Icon, also }: Tab) => (
    <Link key={href} href={href} aria-current={path === href ? 'page' : also?.includes(path) ? 'true' : undefined}>
      <Icon size={20} strokeWidth={1.9} aria-hidden />
      <span>{label}</span>
    </Link>
  );

  return (
    <>
      <header className={s.top}>
        <Link href="/" className={s.brand}>
          <Mark />
          Everworn
        </Link>
        <nav className={s.links} aria-label="Main">
          {TABS.map(link)}
        </nav>
        <div className={s.actions}>
          <Link href="/settings" className={account ? s.me : s.round} aria-label="Settings" title={account?.email}>
            {account ? <Avatar account={account} size={44} /> : <Settings size={20} strokeWidth={1.9} />}
            {expired && <i className={s.dot} />}
          </Link>
          <Link href="/add" className={`button ${s.add}`}>
            <Plus size={19} aria-hidden />
            Add a piece
          </Link>
        </div>
      </header>
      <main>{children}</main>
      <Suspense>
        <SignInBar />
      </Suspense>
      <nav className={s.tabs} aria-label="Main">
        {TABS.slice(0, 2).map(link)}
        <Link href="/add" className={s.plus} aria-label="Add a piece">
          <Plus size={26} />
        </Link>
        {TABS.slice(2).map(link)}
      </nav>
    </>
  );
}
