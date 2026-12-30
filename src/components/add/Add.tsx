'use client';

import { WandSparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/ai/AskAi';
import Details, { type DetailValue, type Draft } from '@/components/piece/Details';
import { PHOTO_PROMPT, describe, ironedShot, shotsOn, type Suggestion } from '@/lib/ai';
import { findMask, onWhite, readPhoto, toBlob } from '@/lib/cutout';
import { db, pack } from '@/lib/db';
import { useProviders } from '@/lib/providers';
import Cutting from './Cutting';
import Editor, { type Finished } from './Editor';
import Ironing from './Ironing';
import PasteReply from './PasteReply';
import Picker from './Picker';
import s from './Add.module.css';

interface DetailsStep {
  at: 'details';
  done: Finished;
  url: string;
  photo: HTMLCanvasElement;
}

type Step =
  | { at: 'pick' }
  | { at: 'cutting'; preview: string }
  | { at: 'edit'; photo: HTMLCanvasElement; mask: ImageBitmap; original: HTMLCanvasElement }
  | DetailsStep;

const blank = (colour: string): Draft => ({
  name: '',
  category: undefined,
  kind: '',
  colour,
  pattern: 'plain',
  fabric: '',
  seasons: ['summer', 'monsoon', 'winter'],
  occasions: ['casual'],
  price: undefined,
});

const untagged = (colour: string): DetailValue => ({
  name: 'New piece',
  category: 'accessory',
  kind: '',
  colour,
  pattern: 'plain',
  fabric: '',
  seasons: [],
  occasions: [],
});

const isPhoto = (file: File) => file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name);
const smallPreview = (photo: HTMLCanvasElement) => photo.toDataURL('image/jpeg', 0.7);

export default function Add() {
  const router = useRouter();
  const { active } = useProviders();
  const [step, setStep] = useState<Step>({ at: 'pick' });
  const [queue, setQueue] = useState<File[]>([]);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');
  const [values, setValues] = useState<Draft>(blank('#8b8d90'));
  const [version, setVersion] = useState(0);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState('');
  const [added, setAdded] = useState(0);
  const [ironing, setIroning] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string }>();
  /** Goes up with every photo, so work started for an earlier one is ignored when it finishes. */
  const run = useRef(0);

  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );
  useEffect(() => {
    scrollTo(0, 0);
  }, [step.at]);

  const dropShot = () => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(undefined);
  };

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
      setStep({ at: 'cutting', preview: smallPreview(photo) });
      const mask = await findMask(photo, setProgress);
      if (mine === run.current) setStep({ at: 'edit', photo, mask, original: photo });
    } catch (e) {
      if (mine !== run.current) return;
      setError(e instanceof Error ? e.message : 'Something went wrong with that photo.');
      setStep({ at: 'pick' });
    }
  };

  const choose = (list: FileList | null) => {
    const [first, ...rest] = [...(list ?? [])].filter(isPhoto);
    if (first) void begin(first, rest);
    else if (list?.length) setError('Choose a photo, such as a JPG or PNG.');
  };

  const fillIn = (found: Suggestion) => {
    setValues((current) => ({ ...current, ...found }));
    setVersion((n) => n + 1);
  };

  const askAi = async (cutout: Blob) => {
    if (!active) return;
    const mine = run.current;
    setReading(true);
    setNote('');
    try {
      const found = await describe(await onWhite(cutout));
      if (mine === run.current) fillIn(found);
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
      const blob = await ironedShot(await toBlob(photo, 'image/jpeg', 0.9));
      if (mine === run.current) setShot({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      if (mine === run.current) setNote((e as Error).message);
    } finally {
      setIroning(false);
    }
  };

  const applyShot = async (blob: Blob, original: HTMLCanvasElement) => {
    const mine = ++run.current;
    dropShot();
    try {
      const photo = await readPhoto(new File([blob], 'ironed.jpg', { type: blob.type }));
      setStep({ at: 'cutting', preview: smallPreview(photo) });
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

  const save = async (details: DetailValue, { done, photo, url }: DetailsStep, unsorted = false) => {
    const id = crypto.randomUUID();
    try {
      const original = await pack(await toBlob(photo, 'image/jpeg', 0.88));
      const cutout = await pack(done.cutout);
      await db.transaction('rw', db.items, db.photos, async () => {
        await db.photos.add({ id, original, cutout });
        await db.items.add({
          ...details,
          ...(unsorted && { unsorted }),
          id,
          favourite: false,
          inLaundry: false,
          worn: [],
          createdAt: new Date().toISOString(),
        });
      });
      void navigator.storage?.persist?.();
    } catch {
      setNote('This browser is out of storage space. Free some up and save again.');
      return;
    }
    URL.revokeObjectURL(url);
    setAdded((n) => n + 1);
    if (queue.length) void begin(queue[0], queue.slice(1));
    else router.push(unsorted ? '/' : `/piece?id=${id}`);
  };

  if (step.at === 'cutting') return <Cutting preview={step.preview} progress={progress} />;

  if (step.at === 'edit') {
    return (
      <div className="page">
        <Editor
          photo={step.photo}
          mask={step.mask}
          onDone={(done) => finishEdit(done, step.original)}
          onBack={() => setStep({ at: 'pick' })}
        />
      </div>
    );
  }

  if (step.at === 'details') {
    return (
      <div className={`page ${s.details}`} style={{ '--c': step.done.colour } as React.CSSProperties}>
        <div className={s.preview}>
          <img src={step.url} alt="Your cut-out" />
        </div>
        <div className={s.form}>
          <h1>Name it and tag it</h1>
          {shotsOn() && (
            <Ironing
              photoUrl={step.url}
              shotUrl={shot?.url}
              busy={ironing}
              onIron={() => iron(step.photo)}
              onUse={() => shot && applyShot(shot.blob, step.photo)}
              onKeep={dropShot}
            />
          )}
          {reading && (
            <p className={s.reading} role="status">
              <WandSparkles size={18} aria-hidden /> {active?.name} is looking at the picture
            </p>
          )}
          {note && (
            <p className={s.note} role="alert">
              {note}
            </p>
          )}
          {!reading && <PasteReply onFound={fillIn} onNote={setNote} />}
          <Details
            key={version}
            value={values}
            busy={reading}
            save={queue.length ? `Save and do the next (${queue.length} left)` : 'Hang it in my wardrobe'}
            onSave={(details) => save(details, step)}
          />
          <button
            type="button"
            className={s.later}
            disabled={reading}
            onClick={() => save(untagged(step.done.colour), step, true)}
          >
            Save it now, name it later
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <header>
        <h1>Add a piece</h1>
        <p>
          Any photo works: on the bed, the floor or a hanger. Good light and a background in a different colour give the
          cleanest cut.
        </p>
      </header>
      {error && (
        <p className={s.note} role="alert">
          {error}
        </p>
      )}
      {added > 0 && !error && <p className={s.added}>{added} added.</p>}
      <Picker onChoose={choose} />
      <section className={s.iron}>
        <div>
          <h2>Want it ironed and straight?</h2>
          <p>
            Cutting out keeps your piece exactly as it is, creases included. For a freshly ironed look, copy this prompt
            into the Gemini or ChatGPT app with your photo, then add the picture it makes here.
          </p>
          <p className="hint">AI redraws the piece, so check that prints and logos still match.</p>
          <CopyButton text={PHOTO_PROMPT} label="Copy the ironing prompt" />
        </div>
        <blockquote>{PHOTO_PROMPT}</blockquote>
      </section>
    </div>
  );
}
