import { Check, ChevronDown, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import s from './Fold.module.css';

const ICONS = {
  on: <Check size={16} strokeWidth={2.6} aria-hidden />,
  wrong: <TriangleAlert size={16} aria-hidden />,
  off: null,
};

interface Props {
  title: string;
  status?: ReactNode;
  state?: keyof typeof ICONS;
  open?: boolean;
  picture?: ReactNode;
  children: ReactNode;
}

export default function Fold({ title, status, state = 'off', open, picture, children }: Props) {
  return (
    <details className={s.fold} open={open}>
      <summary>
        <h2>{title}</h2>
        {status && (
          <span className={s.status} data-state={state}>
            {picture ?? ICONS[state]}
            <span>{status}</span>
          </span>
        )}
        <ChevronDown className={s.arrow} size={22} aria-hidden />
      </summary>
      <div className={s.body}>{children}</div>
    </details>
  );
}
