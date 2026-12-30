'use client';

import { useSyncExternalStore } from 'react';
import { db, onLocalChange } from './db';
import { createDrive, SignedOutError } from './drive';
import { clearSamples } from './samples';
import { syncOnce } from './sync';
import { forgetCity } from './weather';

export interface Account {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export const firstName = (account: Account) => account.name?.split(' ')[0] || account.email;

interface SyncState {
  account?: Account;
  /** Set when someone signs in with a different account from the one this wardrobe belongs to. */
  other?: Account;
  expired?: boolean;
  busy: boolean;
  progress?: { done: number; total: number };
  lastAt?: number;
  error?: string;
}

const ACCOUNT_KEY = 'everworn.account';
/** Set after disconnecting, so a sign-in that couldn't be cleared while offline isn't picked up again. */
const DISCONNECTED_KEY = 'everworn.disconnected';
const IDLE: SyncState = { busy: false };

let state = IDLE;
const listeners = new Set<() => void>();

const set = (next: Partial<SyncState>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useSync = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => IDLE,
  );

let token: { value: string; until: number } | undefined;

async function requestToken(): Promise<(Account & { accessToken: string; expiresIn: number }) | null> {
  const res = await fetch('/api/auth/token', { method: 'POST' });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error('Google sign-in isn’t answering right now. Everworn will try again.');
  return res.json();
}

const remember = ({ sub, email, name, picture }: Account) => {
  const account = { sub, email, name, picture };
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  set({ account });
};

async function getToken(fresh?: boolean) {
  if (!fresh && token && token.until > Date.now()) return token.value;
  const granted = await requestToken();
  // Another account's sign-in must never receive this wardrobe.
  if (!granted || granted.sub !== state.account?.sub) return null;
  remember(granted);
  token = { value: granted.accessToken, until: Date.now() + (granted.expiresIn - 300) * 1000 };
  return token.value;
}

const drive = createDrive(getToken);
let syncAgain = false;

export async function syncNow() {
  if (!state.account || state.other || state.expired) return;
  if (state.busy) {
    syncAgain = true;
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
    if (syncAgain) {
      syncAgain = false;
      void syncNow();
    }
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

const syncSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(syncNow, 2500);
};

const adopt = (account: Account) => {
  localStorage.removeItem(DISCONNECTED_KEY);
  remember(account);
  set({ other: undefined, expired: false });
  void syncNow();
};

const RESULTS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  scope:
    'Everworn needs permission to keep your wardrobe in its own hidden folder in your Drive. Connect again and leave that box ticked.',
  failed: 'Google sign-in didn’t finish. Try again.',
};

/** Browsers may clear a site's data but keep its cookies, so the sign-in can be picked up again. */
async function recover() {
  try {
    const res = await fetch('/api/auth/status');
    const { known } = (await res.json()) as { known?: Account };
    if (known) remember(known);
  } catch {}
}

function loadAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null;
    if (saved?.sub) set({ account: saved });
  } catch {}
}

async function finishSignIn(result: string) {
  if (result !== 'ok') return set({ error: RESULTS[result] ?? RESULTS.failed });
  try {
    const granted = await requestToken();
    if (!granted) return set({ error: RESULTS.failed });
    const { sub, email, name, picture } = granted;
    const signedIn: Account = { sub, email, name, picture };
    if (state.account && state.account.sub !== sub) set({ other: signedIn });
    else adopt(signedIn);
  } catch (e) {
    set({ error: (e as Error).message });
  }
}

let started = false;

export async function startSync() {
  if (started) return;
  started = true;
  loadAccount();
  onLocalChange(syncSoon);
  addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });

  const url = new URL(location.href);
  const result = url.searchParams.get('drive');
  if (!result) {
    if (!state.account && !localStorage.getItem(DISCONNECTED_KEY)) await recover();
    void syncNow();
    return;
  }
  url.searchParams.delete('drive');
  history.replaceState(history.state, '', url);
  await finishSignIn(result);
}

export const switchAccount = () => {
  token = undefined;
  if (state.other) adopt(state.other);
};

/** Stops syncing on this device. The wardrobe stays here and in Drive. */
export async function disconnectDrive() {
  clearTimeout(timer);
  token = undefined;
  localStorage.removeItem(ACCOUNT_KEY);
  localStorage.setItem(DISCONNECTED_KEY, '1');
  state = IDLE;
  set({});
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
}

/** Erases the wardrobe on this device and, when connected, its hidden copy in Drive. Neither can be undone. */
export async function deleteEverything() {
  if (state.account) await drive.removeAll();
  await disconnectDrive();
  await clearSamples();
  await Promise.all([db.items, db.photos, db.looks, db.trips, db.plans, db.gone].map((table) => table.clear()));
  forgetCity();
  Object.keys(localStorage)
    .filter((key) => key.startsWith('everworn.') && key !== DISCONNECTED_KEY)
    .forEach((key) => localStorage.removeItem(key));
}
