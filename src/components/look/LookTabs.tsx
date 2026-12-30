'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import s from './LookTabs.module.css';

const TABS = [
  ['/style', 'New looks'],
  ['/mix', 'Mix'],
  ['/looks', 'Saved'],
  ['/calendar', 'Calendar'],
];

export default function LookTabs() {
  const path = usePathname();
  return (
    <nav className={s.tabs} aria-label="Looks">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
