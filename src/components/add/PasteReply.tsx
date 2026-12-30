import { CopyButton } from '@/components/ai/AskAi';
import { DETAILS_PROMPT, parseSuggestion, type Suggestion } from '@/lib/ai';
import s from './Add.module.css';

interface Props {
  onFound: (found: Suggestion) => void;
  onNote: (note: string) => void;
}

export default function PasteReply({ onFound, onNote }: Props) {
  const read = (reply: string) => {
    if (!reply.trim()) return onNote('');
    const found = parseSuggestion(reply);
    if (found) onFound(found);
    onNote(found ? '' : 'That reply can’t be read. Copy everything from { to } and paste it again.');
  };

  return (
    <details className={s.help}>
      <summary>Fill this in with your own AI app</summary>
      <p>Copy the prompt, send it with your photo to Gemini, ChatGPT or Claude, then paste the reply here.</p>
      <CopyButton text={DETAILS_PROMPT} label="Copy the prompt" />
      <label className="field">
        <span>Paste the reply</span>
        <textarea rows={3} onChange={(e) => read(e.target.value)} />
      </label>
    </details>
  );
}
