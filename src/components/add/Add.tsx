'use client';

import { ImagePlus, WandSparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/ai/AskAi';
import Details, { type DetailValue, type Draft } from '@/components/piece/Details';
import { DETAILS_PROMPT, PHOTO_PROMPT, describe, ironedShot, parseSuggestion, SHOT_PRICE, shotsOn, type Suggestion } from '@/lib/ai';
import { findMask, onWhite, readPhoto, toBlob } from '@/lib/cutout';
import { db, pack } from '@/lib/db';
import { useProviders } from '@/lib/providers';
import Editor, { type Finished } from './Editor';
import s from './Add.module.css';

type Step =
  | { at: 'pick' }
  | { at: 'cutting'; preview: string }
  | { at: 'edit'; photo: HTMLCanvasElement; mask: ImageBitmap; original: HTMLCanvasElement }
  | { at: 'details'; done: Finished; url: string; photo: HTMLCanvasElement };

const blank = (colour: string): Draft => ({ name: '', category: undefined, kind: '', colour, pattern: 'plain', fabric: '', seasons: ['summer', 'monsoon', 'winter'], occasions: ['casual'], price: undefined });

export default function Add() {
  const router = useRouter();
  const { active } = useProviders();
  const [step, setStep] = useState<Step>({ at: 'pick' });
  const [queue, setQueue] = useState<File[]>([]);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [values, setValues] = useState<Draft>(blank('#8b8d90'));
  const [version, setVersion] = useState(0);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState('');
  const [added, setAdded] = useState(0);
  const [ironing, setIroning] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string }>();
  const input = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  useEffect(() => () => { run.current++; }, []);
  useEffect(() => {
    scrollTo(0, 0);
  }, [step.at]);

  const begin = async (file: File, rest: File[]) => {
    const mine = ++run.current;
    setQueue(rest);
    dropShot();
    setError('');
    setNote('');
    setProgress(undefined);
    try {
      const photo = await readPhoto(file);
      if (mine !== run.current) return;
      setStep({ at: 'cutting', preview: photo.toDataURL('image/jpeg', 0.7) });
      const mask = await findMask(photo, setProgress);
      if (mine === run.current) setStep({ at: 'edit', photo, mask, original: photo });
    } catch (e) {
      if (mine !== run.current) return;
      setError(e instanceof Error ? e.message : 'Something went wrong with that photo.');
      setStep({ at: 'pick' });
    }
  };

  const choose = (list: FileList | null) => {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (files.length) void begin(files[0], files.slice(1));
    else if (list?.length) setError('Choose a photo, such as a JPG or PNG.');
  };

  const apply = (found: Suggestion) => {
    setValues((v) => ({ ...v, ...found }));
    setVersion((n) => n + 1);
  };

  const askAi = async (cutout: Blob) => {
    if (!active) return;
    const mine = run.current;
    setReading(true);
    setNote('');
    try {
      const found = await describe(await onWhite(cutout));
      if (mine === run.current) apply(found);
    } catch (e) {
      if (mine === run.current) setNote((e as Error).message);
    } finally {
      setReading(false);
    }
  };

  const iron = async (photo: HTMLCanvasElement) => {
    const mine = run.current;
    setIroning(true);
    setNote('');
    try {
      const made = await ironedShot(await toBlob(photo, 'image/jpeg', 0.9));
      if (mine === run.current) setShot({ blob: made, url: URL.createObjectURL(made) });
    } catch (e) {
      if (mine === run.current) setNote((e as Error).message);
    } finally {
      setIroning(false);
    }
  };
  const dropShot = () => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(undefined);
  };
  const applyShot = async (made: Blob, original: HTMLCanvasElement) => {
    const mine = ++run.current;
    dropShot();
    try {
      const photo = await readPhoto(new File([made], 'ironed.jpg', { type: made.type }));
      setStep({ at: 'cutting', preview: photo.toDataURL('image/jpeg', 0.7) });
      const mask = await findMask(photo, setProgress);
      if (mine === run.current) setStep({ at: 'edit', photo, mask, original });
    } catch (e) {
      if (mine !== run.current) return;
      setError((e as Error).message);
      setStep({ at: 'pick' });
    }
  };

  const finishEdit = (done: Finished, photo: HTMLCanvasElement) => {
    setValues(blank(done.colour));
    setVersion((n) => n + 1);
    setStep({ at: 'details', done, photo, url: URL.createObjectURL(done.cutout) });
    void askAi(done.cutout);
  };

  const save = async (v: DetailValue, now: Extract<Step, { at: 'details' }>, unsorted = false) => {
    const id = crypto.randomUUID();
    try {
      const original = await pack(await toBlob(now.photo, 'image/jpeg', 0.88));
      const cutout = await pack(now.done.cutout);
      await db.transaction('rw', db.items, db.photos, async () => {
        await db.photos.add({ id, original, cutout });
        await db.items.add({ ...v, ...(unsorted && { unsorted }), id, favourite: false, inLaundry: false, worn: [], createdAt: new Date().toISOString() });
      });
      void navigator.storage?.persist?.();
    } catch {
      setNote('This browser is out of storage space. Free some up and save again.');
      return;
    }
    URL.revokeObjectURL(now.url);
    setAdded((n) => n + 1);
    if (queue.length) void begin(queue[0], queue.slice(1));
    else router.push(unsorted ? '/' : `/piece?id=${id}`);
  };

  if (step.at === 'cutting')
    return (
      <div className={s.cutting} role="status">
        <div className={s.scan}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.preview} alt="" />
          <i />
        </div>
        <h1>{progress !== undefined && progress < 1 ? 'Getting the scissors' : 'Cutting it out'}</h1>
        {progress !== undefined && progress < 1 ? (
          <>
            <progress value={progress} />
            <p>Downloading the cut-out tool, {Math.round(progress * 91)} of 91 MB. This happens once, and then it works offline.</p>
          </>
        ) : <p>Your photo stays on this device.</p>}
      </div>
    );

  if (step.at === 'edit')
    return <div className="page"><Editor photo={step.photo} mask={step.mask} onDone={(d) => finishEdit(d, step.original)} onBack={() => setStep({ at: 'pick' })} /></div>;

  if (step.at === 'details')
    return (
      <div className={`page ${s.details}`} style={{ '--c': step.done.colour } as React.CSSProperties}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className={s.preview}><img src={step.url} alt="Your cut-out" /></div>
        <div className={s.form}>
          <h1>Name it and tag it</h1>
          {shotsOn() && (shot ? (
            <div className={s.shot}>
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <figure><img src={step.url} alt="" /><figcaption>Your photo</figcaption></figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <figure><img src={shot.url} alt="" /><figcaption>Ironed by AI</figcaption></figure>
              </div>
              <p>Check that the print, logo and buttons still match.</p>
              <div className={s.row}>
                <button type="button" className="button" onClick={() => applyShot(shot.blob, step.photo)}>Use the ironed one</button>
                <button type="button" className="button plain" onClick={dropShot}>Keep my photo</button>
              </div>
            </div>
          ) : (
            <div className={s.row}>
              <button type="button" className="button plain" disabled={ironing} onClick={() => iron(step.photo)}>{ironing ? 'Ironing, this can take a minute' : 'Iron it with AI (beta)'}</button>
              <span className="hint">Google charges your key {SHOT_PRICE} each time.</span>
            </div>
          ))}
          {reading && <p className={s.reading} role="status"><WandSparkles size={18} aria-hidden /> {active?.name} is looking at the picture</p>}
          {note && <p className={s.note} role="alert">{note}</p>}
          {!reading && (
            <details className={s.help}>
              <summary>Fill this in with your own AI app</summary>
              <p>Copy the prompt, send it with your photo to Gemini, ChatGPT or Claude, then paste the reply here.</p>
              <CopyButton text={DETAILS_PROMPT} label="Copy the prompt" />
              <label className="field">
                <span>Paste the reply</span>
                <textarea rows={3} onChange={(e) => {
                  if (!e.target.value.trim()) return setNote('');
                  const found = parseSuggestion(e.target.value);
                  if (found) { apply(found); setNote(''); } else setNote('That reply can’t be read. Copy everything from { to } and paste it again.');
                }} />
              </label>
            </details>
          )}
          <Details key={version} value={values} busy={reading} save={queue.length ? `Save and do the next (${queue.length} left)` : 'Hang it in my wardrobe'} onSave={(v) => save(v, step)} />
          <button type="button" className={s.later} disabled={reading} onClick={() => save({ name: 'New piece', category: 'accessory', kind: '', colour: step.done.colour, pattern: 'plain', fabric: '', seasons: [], occasions: [] }, step, true)}>Save it now, name it later</button>
        </div>
      </div>
    );

  return (
    <div className="page">
      <header>
        <h1>Add a piece</h1>
        <p>Any photo works: on the bed, the floor or a hanger. Good light and a background in a different colour give the cleanest cut.</p>
      </header>
      {error && <p className={s.note} role="alert">{error}</p>}
      {added > 0 && !error && <p className={s.added}>{added} added.</p>}
      <button
        className={s.drop}
        data-over={over}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files); }}
      >
        <ImagePlus size={40} strokeWidth={1.4} aria-hidden />
        <strong>Take or choose photos</strong>
        <span>You can pick several at once</span>
      </button>
      <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { choose(e.target.files); e.target.value = ''; }} />
      <section className={s.iron}>
        <div>
          <h2>Want it ironed and straight?</h2>
          <p>Cutting out keeps your piece exactly as it is, creases included. For a freshly ironed look, copy this prompt into the Gemini or ChatGPT app with your photo, then add the picture it makes here.</p>
          <p className="hint">AI redraws the piece, so check that prints and logos still match.</p>
          <CopyButton text={PHOTO_PROMPT} label="Copy the ironing prompt" />
        </div>
        <blockquote>{PHOTO_PROMPT}</blockquote>
      </section>
    </div>
  );
}
