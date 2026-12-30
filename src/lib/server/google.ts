import { nonce } from './seal';

export const SESSION_COOKIE = 'ew_session';
export const STATE_COOKIE = 'ew_state';
export const YEAR = 365 * 86_400;

/** A signed-in Google account. */
export interface GoogleSession {
  /** Empty once Google has ended the sign-in. The rest stays, so the person can continue with the same account. */
  refreshToken: string;
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  /** When the cookie was last renewed. */
  at?: number;
}

/** Drive's hidden folder for this app, and nothing else in Drive. */
const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';
const coversDrive = (scope?: string) => !!scope?.split(' ').includes(DRIVE);

export const publicProfile = ({ sub, email, name, picture }: GoogleSession) => ({ sub, email, name, picture });

export const googleConfig = () => {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, SESSION_SECRET: session } = process.env;
  return id && secret && session ? { id, secret } : null;
};

export function readCookie(req: Request, name: string) {
  for (const part of req.headers.get('cookie')?.split(';') ?? []) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
}

export const cookie = (name: string, value: string, seconds: number, path = '/api/auth', sameSite = 'Lax') =>
  `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${seconds}; HttpOnly; SameSite=${sameSite}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

/** Only paths on this site, so signing in can't be used to send someone elsewhere. */
export const safeReturn = (p: unknown) => (typeof p === 'string' && /^\/(?!\/)[^\\\x00-\x1f]*$/.test(p) ? p : '/');

/** Sends the browser to Google, remembering in a cookie why it went. */
export function toGoogle(req: Request, why: { back?: string; approved?: string }, account?: { hint?: string; choose?: boolean }) {
  const state = nonce();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: googleConfig()!.id,
    redirect_uri: `${new URL(req.url).origin}/api/auth/callback`,
    response_type: 'code',
    // Connected AI apps have no use for a name or picture, so they aren't asked for.
    scope: `openid email ${why.approved ? '' : 'profile '}${DRIVE}`,
    access_type: 'offline',
    // Google only returns a refresh token when the person confirms, and each device needs its own.
    prompt: account?.choose ? 'select_account consent' : 'consent',
    ...(account?.hint && { login_hint: account.hint }),
    state,
  }).toString();
  return new Response(null, { status: 303, headers: { Location: url.toString(), 'Set-Cookie': cookie(STATE_COOKIE, JSON.stringify({ state, ...why }), 600), 'Cache-Control': 'no-store' } });
}

const post = (body: Record<string, string>) =>
  fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ ...body, client_id: googleConfig()!.id, client_secret: googleConfig()!.secret }), signal: AbortSignal.timeout(9000) });

export async function exchangeCode(req: Request, code: string): Promise<GoogleSession | 'scope' | null> {
  const res = await post({ code, redirect_uri: `${new URL(req.url).origin}/api/auth/callback`, grant_type: 'authorization_code' });
  const t = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string };
  if (!res.ok || !t.id_token) return null;
  if (!coversDrive(t.scope)) return 'scope';
  if (!t.refresh_token) return null;
  // This came straight from Google over TLS, so the signature doesn't need checking.
  const { sub, email, name, picture } = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString()) as { sub: string; email?: string; name?: string; picture?: string };
  return { refreshToken: t.refresh_token, sub, email: email ?? '', name, picture: picture?.startsWith('https://') ? picture : undefined };
}

/** A short-lived Drive token. 'revoked' means the person has to sign in again. */
export async function accessToken(refreshToken: string): Promise<{ accessToken: string; expiresIn: number } | 'revoked' | null> {
  try {
    const res = await post({ refresh_token: refreshToken, grant_type: 'refresh_token' });
    const t = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; scope?: string; error?: string };
    // Sign-ins from before the hidden folder was used don't cover it, so they have to be renewed too.
    if (t.error === 'invalid_grant' || (t.scope && !coversDrive(t.scope))) return 'revoked';
    return res.ok && t.access_token ? { accessToken: t.access_token, expiresIn: t.expires_in ?? 3600 } : null;
  } catch {
    return null;
  }
}
