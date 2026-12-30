import logo from '@/lib/logo.json';

/** The Everworn mark: an E on a hanger. Takes the colour of the text around it. */
export const Mark = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="42 4 172 238" fill="currentColor" aria-hidden><path d={logo.main} /></svg>
);
