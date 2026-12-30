'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { setShots, SHOT_PRICE, shotsOn, testKey } from '@/lib/ai';
import { connect, disconnect, getKey, getModel, PROVIDERS, setModel, choose, useProviders, type Provider } from '@/lib/providers';
import Fold from './Fold';
import s from './Assistants.module.css';

function Connect({ p }: { p: Provider }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      await testKey(p.id, key);
      connect(p.id, key);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <ol>
        <li>Open <a href={p.keys.url} target="_blank" rel="noreferrer">{p.keys.site}</a> and sign in.</li>
        <li>Create an API key and copy it.</li>
        <li>Paste it here.</li>
      </ol>
      <label className="field"><span>{p.name} key</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
      {error && <p className={s.bad} role="alert">{error}</p>}
      <button className="button" disabled={busy || key.trim().length < 20}>{busy ? 'Checking the key' : `Connect ${p.name}`}</button>
      <p className="hint">The key stays in this browser and is only sent to {p.name}. {p.note} <a href={p.terms} target="_blank" rel="noreferrer">How {p.name} handles your data</a></p>
    </form>
  );
}

function Model({ p }: { p: Provider }) {
  const [model, pick] = useState(() => getModel(p.id));
  const listed = p.models.some((m) => m.id === model);
  const [typing, setTyping] = useState(!listed);
  const [typed, setTyped] = useState(listed ? '' : model);
  if (p.models.length === 1 && !p.anyModel) return <p>Uses {p.models[0].name}.</p>;
  const save = (id: string) => { pick(id); setModel(p.id, id); };
  return (
    <>
      <label className="field"><span>Model</span>
        <select value={typing ? 'other' : model} onChange={(e) => { const other = e.target.value === 'other'; setTyping(other); if (!other) save(e.target.value); }}>
          {p.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          {p.anyModel && <option value="other">Another model</option>}
        </select>
      </label>
      {typing && (
        <form onSubmit={(e) => { e.preventDefault(); save(typed.trim()); }}>
          <label className="field"><span>Model name, copied from {p.name}</span><input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="company/model" /></label>
          <button className="button plain" disabled={!typed.trim() || typed.trim() === model}>{typed.trim() && typed.trim() === model ? 'Model saved' : 'Save the model'}</button>
          <p className="hint">Pick one that can read pictures. Models that aren’t marked free use your {p.name} credit.</p>
        </form>
      )}
    </>
  );
}

function Shots() {
  const [on, setOn] = useState(shotsOn);
  return <label className={s.check}><input type="checkbox" checked={on} onChange={(e) => { setShots(e.target.checked); setOn(e.target.checked); }} /><span><strong>Ironed photos (beta)</strong><br />Adds a button that asks Gemini to redraw your photo without creases. This isn’t free: Google charges your key {SHOT_PRICE} for each picture, and billing must be on.</span></label>;
}

function Row({ p, has, active }: { p: Provider; has: boolean; active: boolean }) {
  return (
    <details className={s.row} name="assistant" data-on={has}>
      <summary>
        <span className={s.badge} aria-hidden>{has ? <Check size={20} strokeWidth={2.6} /> : p.name[0]}</span>
        <span className={s.name}><strong>{p.name}</strong><small>{has ? `Key ends in ${getKey(p.id)?.slice(-4)}` : p.about}</small></span>
        <span className={s.tag} data-kind={active ? 'active' : has ? 'on' : p.free ? 'free' : 'paid'}>{active ? 'In use' : has ? 'Connected' : p.free ? 'Free plan' : 'Paid (beta)'}</span>
        <ChevronDown className={s.arrow} size={20} aria-hidden />
      </summary>
      <div className={s.body}>
        {has ? (
          <>
            <Model p={p} />
            {p.id === 'gemini' && <Shots />}
            <div className={s.actions}>
              {!active && <button className="button" onClick={() => choose(p.id)}>Use {p.name}</button>}
              <button className="button plain" onClick={() => disconnect(p.id)}>Disconnect {p.name}</button>
            </div>
            <p className="hint">{p.note}</p>
          </>
        ) : <Connect p={p} />}
      </div>
    </details>
  );
}

export default function Assistants() {
  const { connected, active } = useProviders();
  const order = [...PROVIDERS].sort((a, b) => Number(connected.includes(b.id)) - Number(connected.includes(a.id)));
  const others = connected.length - 1;
  return (
    <Fold title="AI assistant" state={active ? 'on' : 'off'} status={active ? `${active.name} connected${others > 0 ? `, ${others} more` : ''}` : 'Not connected'}>
      <p>{active ? `${active.name} names and tags new photos and suggests looks and trips. You can connect more than one and switch.` : 'Optional. Connect one and Everworn names and tags your photos and suggests looks and trips. Start with one that has a free plan.'}</p>
      <div className={s.rows}>{order.map((p) => <Row key={`${p.id}${connected.includes(p.id)}`} p={p} has={connected.includes(p.id)} active={active?.id === p.id} />)}</div>
    </Fold>
  );
}
