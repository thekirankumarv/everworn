import { SHOT_PRICE } from '@/lib/ai';
import s from './Add.module.css';

interface Props {
  photoUrl: string;
  shotUrl?: string;
  busy: boolean;
  onIron: () => void;
  onUse: () => void;
  onKeep: () => void;
}

function Picture({ url, caption }: { url: string; caption: string }) {
  return (
    <figure>
      <img src={url} alt="" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function Ironing({ photoUrl, shotUrl, busy, onIron, onUse, onKeep }: Props) {
  if (!shotUrl) {
    return (
      <div className={s.row}>
        <button type="button" className="button plain" disabled={busy} onClick={onIron}>
          {busy ? 'Ironing, this can take a minute' : 'Iron it with AI (beta)'}
        </button>
        <span className="hint">Google charges your key {SHOT_PRICE} each time.</span>
      </div>
    );
  }
  return (
    <div className={s.shot}>
      <div>
        <Picture url={photoUrl} caption="Your photo" />
        <Picture url={shotUrl} caption="Ironed by AI" />
      </div>
      <p>Check that the print, logo and buttons still match.</p>
      <div className={s.row}>
        <button type="button" className="button" onClick={onUse}>
          Use the ironed one
        </button>
        <button type="button" className="button plain" onClick={onKeep}>
          Keep my photo
        </button>
      </div>
    </div>
  );
}
