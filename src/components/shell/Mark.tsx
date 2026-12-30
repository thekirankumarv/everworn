import logo from '@/lib/logo.json';

export const Mark = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="42 4 172 238" fill="currentColor" aria-hidden>
    <path d={logo.main} />
  </svg>
);
