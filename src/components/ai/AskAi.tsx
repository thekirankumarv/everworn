'use client';

import { Check, Copy, WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { askText } from '@/lib/ai';
import { useProviders } from '@/lib/providers';
import s from './AskAi.module.css';

type CopyState = 'idle' | 'done' | 'failed';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<CopyState>('idle');
  const show = (result: CopyState) => {
    setState(result);
    setTimeout(() => setState('idle'), 2200);
  };
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => show('done'),
      () => show('failed'),
    );
  const labels = { idle: label, done: 'Copied', failed: 'Copying was blocked' };
  const Icon = state === 'done' ? Check : Copy;
  return (
    <button type="button" className="button plain" onClick={copy}>
      <Icon size={18} aria-hidden />
      {labels[state]}
    </button>
  );
}

interface Props {
  label: string;
  prompt: () => string;
  onReply: (reply: string) => string | undefined | Promise<string | undefined>;
}

/** Runs a prompt with the AI the person connected, or lets them carry it to their own AI app and paste the reply. */
export default function AskAi({ label, prompt, onReply }: Props) {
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

  const paste = async (reply: string) => setError(reply.trim() ? ((await onReply(reply)) ?? '') : '');

  return (
    <div className={s.ask}>
      {active ? (
        <button type="button" className="button plain" disabled={busy} onClick={run}>
          <WandSparkles size={18} aria-hidden />
          {busy ? `${active.name} is thinking` : label}
        </button>
      ) : (
        <details>
          <summary>
            <WandSparkles size={18} aria-hidden />
            {label}
          </summary>
          <div>
            <p>
              Copy the prompt into Gemini, ChatGPT or Claude, then paste the reply here. It lists the names of your
              pieces, not your photos.
            </p>
            <CopyButton text={prompt()} label="Copy the prompt" />
            <label className="field">
              <span>Paste the reply</span>
              <textarea rows={3} onChange={(e) => paste(e.target.value)} />
            </label>
          </div>
        </details>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
