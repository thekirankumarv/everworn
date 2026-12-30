import { Check, ChevronDown, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import s from './Fold.module.css';

export type State = 'on' | 'wrong' | 'off';

/** A section that folds down to one line, which still says how things stand. */
export default function Fold({ title, status, state = 'off', open, picture, children }: { title: string; status?: ReactNode; state?: State; open?: boolean; picture?: ReactNode; children: ReactNode }) {
  return (
    <details className={s.fold} open={open}>
      <summary>
        <h2>{title}</h2>
        {status && <span className={s.status} data-state={state}>{picture ?? (state === 'on' ? <Check size={16} strokeWidth={2.6} aria-hidden /> : state === 'wrong' ? <TriangleAlert size={16} aria-hidden /> : null)}<span>{status}</span></span>}
        <ChevronDown className={s.arrow} size={22} aria-hidden />
      </summary>
      <div className={s.body}>{children}</div>
    </details>
  );
}
