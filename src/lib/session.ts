'use client';

import { useSyncExternalStore } from 'react';
import { db, onLocalChange } from './db';
import { createDrive, SignedOutError } from './drive';
import { clearSamples } from './samples';
import { syncOnce } from './sync';

/** The Google account this wardrobe belongs to on this device. */
export interface Account {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

/** What to call someone in a sentence or on a button. */
export const firstName = (a: Account) => a.name?.split(' ')[0] || a.email;

export interface SyncState {
  account?: Account;
  /** Set when someone signs in with a different account from the one this wardrobe belongs to. */
  other?: Account;
  /** Google stopped accepting the sign-in. */
  expired?: boolean;
  busy: boolean;
  progress?: { done: number; total: number };
  lastAt?: number;
  error?: string;
}

const KEY = 'everworn.account';
/** Set after disconnecting, so a sign-in that couldn't be cleared while offline isn't picked up again. */
const OFF = 'everworn.disconnected';
const IDLE: SyncState = { busy: false };
let state = IDLE;
const listeners = new Set<() => void>();
const set = (next: Partial<SyncState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useSync = () => useSyncExternalStore(subscribe, () => state, () => IDLE);

let token: { value: string; until: number } | undefined;

async function requestToken(): Promise<(Account & { accessToken: string; expiresIn: number }) | null> {
  const res = await fetch('/api/auth/token', { method: 'POST' });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error('Google sign-in isn’t answering right now. Everworn will try again.');
  return res.json();
}

const remember = ({ sub, email, name, picture }: Account) => {
  const account = { sub, email, name, picture };
  localStorage.setItem(KEY, JSON.stringify(account));
  set({ account });
};

async function getToken(fresh?: boolean) {
  if (!fresh && token && token.until > Date.now()) return token.value;
  const t = await requestToken();
  // Another account's sign-in must never receive this wardrobe.
  if (!t || t.sub !== state.account?.sub) return null;
  remember(t);
  token = { value: t.accessToken, until: Date.now() + (t.expiresIn - 300) * 1000 };
  return token.value;
}

const drive = createDrive(getToken);
let again = false;

export async function syncNow() {
  if (!state.account || state.other || state.expired) return;
  if (state.busy) {
    again = true;
    return;
  }
  set({ busy: true, error: undefined });
  try {
    // One tab at a time, so two tabs don't upload the same picture twice.
    const run = () => syncOnce(drive, (done, total) => set({ progress: { done, total } }));
    await (navigator.locks ? navigator.locks.request('everworn-sync', run) : run());
    set({ lastAt: Date.now() });
  } catch (e) {
    set(e instanceof SignedOutError ? { expired: true } : { error: (e as Error).message });
  } finally {
    set({ busy: false, progress: undefined });
    if (again) {
      again = false;
      void syncNow();
    }
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
const soon = () => {
  clearTimeout(timer);
  timer = setTimeout(syncNow, 2500);
};

const adopt = (account: Account) => {
  localStorage.removeItem(OFF);
  remember(account);
  set({ other: undefined, expired: false });
  void syncNow();
};

const RESULTS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  scope: 'Everworn needs permission to keep your wardrobe in its own hidden folder in your Drive. Connect again and leave that box ticked.',
  failed: 'Google sign-in didn’t finish. Try again.',
};

/** Browsers may clear a site's data while keeping its sign-in. Picks that sign-in up again instead of asking for a new one. */
async function recover() {
  try {
    const { known } = (await (await fetch('/api/auth/status')).json()) as { known?: Account };
    if (known) remember(known);
  } catch {}
}

let started = false;
/** Loads the saved account, finishes a sign-in that just returned from Google, and keeps the wardrobe in sync. */
export async function startSync() {
  if (started) return;
  started = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Account | null;
    if (saved?.sub) set({ account: saved });
  } catch {}
  onLocalChange(soon);
  addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());

  const url = new URL(location.href);
  const result = url.searchParams.get('drive');
  if (!result) {
    if (!state.account && !localStorage.getItem(OFF)) await recover();
    return void syncNow();
  }
  url.searchParams.delete('drive');
  history.replaceState(history.state, '', url);
  if (result !== 'ok') return set({ error: RESULTS[result] ?? RESULTS.failed });
  try {
    const t = await requestToken();
    if (!t) return set({ error: RESULTS.failed });
    const who: Account = { sub: t.sub, email: t.email, name: t.name, picture: t.picture };
    if (state.account && state.account.sub !== t.sub) set({ other: who });
    else adopt(who);
  } catch (e) {
    set({ error: (e as Error).message });
  }
}

/** Copies this device's wardrobe into the newly signed-in account. */
export const switchAccount = () => {
  token = undefined;
  if (state.other) adopt(state.other);
};

/** Stops syncing on this device. The wardrobe stays here and in Drive. */
export async function disconnectDrive() {
  clearTimeout(timer);
  token = undefined;
  localStorage.removeItem(KEY);
  localStorage.setItem(OFF, '1');
  state = IDLE;
  set({});
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
}

/** Erases the wardrobe on this device and, when connected, its hidden copy in Drive. Neither can be undone. */
export async function deleteEverything() {
  if (state.account) await drive.removeAll();
  await disconnectDrive();
  await clearSamples();
  await Promise.all([db.items, db.photos, db.looks, db.trips, db.plans, db.gone].map((t) => t.clear()));
  Object.keys(localStorage).filter((k) => k.startsWith('everworn.') && k !== OFF).forEach((k) => localStorage.removeItem(k));
}
