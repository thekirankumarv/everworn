'use client';

import { Check, Copy, WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { askText } from '@/lib/ai';
import { useProviders } from '@/lib/providers';
import s from './AskAi.module.css';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  return (
    <button
      type="button"
      className="button plain"
      onClick={() => navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed')).then(() => setTimeout(() => setState('idle'), 2200))}
    >
      {state === 'done' ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
      {state === 'done' ? 'Copied' : state === 'failed' ? 'Copying was blocked' : label}
    </button>
  );
}

/** Runs a prompt with the AI the person connected, or lets them carry it to their own AI app and paste the reply. */
export default function AskAi({ label, prompt, onReply }: { label: string; prompt: () => string; onReply: (reply: string) => string | undefined | Promise<string | undefined> }) {
  const { active } = useProviders();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setError((await onReply(await askText(prompt()))) ?? '');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.ask}>
      {active ? (
        <button type="button" className="button plain" disabled={busy} onClick={run}><WandSparkles size={18} aria-hidden />{busy ? `${active.name} is thinking` : label}</button>
      ) : (
        <details>
          <summary><WandSparkles size={18} aria-hidden />{label}</summary>
          <div>
            <p>Copy the prompt into Gemini, ChatGPT or Claude, then paste the reply here. It lists the names of your pieces, not your photos.</p>
            <CopyButton text={prompt()} label="Copy the prompt" />
            <label className="field"><span>Paste the reply</span><textarea rows={3} onChange={async (e) => setError(e.target.value.trim() ? ((await onReply(e.target.value)) ?? '') : '')} /></label>
          </div>
        </details>
      )}
      {error && <p className={s.error} role="alert">{error}</p>}
    </div>
  );
}
