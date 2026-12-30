import { nonce } from './seal';

export const SESSION_COOKIE = 'ew_session';
export const STATE_COOKIE = 'ew_state';
export const YEAR = 365 * 86_400;

export interface GoogleSession {
  /** Empty once Google has ended the sign-in. The rest stays, so the person can continue with the same account. */
  refreshToken: string;
  sub: string;
  email: string;
  name?: string;
  picture?: string;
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
    const [key, ...value] = part.trim().split('=');
    if (key !== name) continue;
    try {
      return decodeURIComponent(value.join('='));
    } catch {
      return;
    }
  }
}

export function cookie(name: string, value: string, seconds: number, path = '/api/auth', sameSite = 'Lax') {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${seconds}; HttpOnly; SameSite=${sameSite}${secure}`;
}

/** Only paths on this site, so signing in can't be used to send someone elsewhere. */
export const safeReturn = (path: unknown) =>
  typeof path === 'string' && /^\/(?!\/)[^\\\x00-\x1f]*$/.test(path) ? path : '/';

const callbackUrl = (req: Request) => `${new URL(req.url).origin}/api/auth/callback`;

export function toGoogle(
  req: Request,
  why: { back?: string; approved?: string },
  account?: { hint?: string; choose?: boolean },
) {
  const state = nonce();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: googleConfig()!.id,
    redirect_uri: callbackUrl(req),
    response_type: 'code',
    // Connected AI apps have no use for a name or picture, so they aren't asked for.
    scope: `openid email ${why.approved ? '' : 'profile '}${DRIVE}`,
    access_type: 'offline',
    // Google only returns a refresh token when the person confirms, and each device needs its own.
    prompt: account?.choose ? 'select_account consent' : 'consent',
    ...(account?.hint && { login_hint: account.hint }),
    state,
  }).toString();
  return new Response(null, {
    status: 303,
    headers: {
      Location: url.toString(),
      'Set-Cookie': cookie(STATE_COOKIE, JSON.stringify({ state, ...why }), 600),
      'Cache-Control': 'no-store',
    },
  });
}

const requestToken = (body: Record<string, string>) => {
  const { id, secret } = googleConfig()!;
  return fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ ...body, client_id: id, client_secret: secret }),
    signal: AbortSignal.timeout(9000),
  });
};

interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

const readReply = (res: Response): Promise<TokenReply> => res.json().catch(() => ({}));

interface IdClaims {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
}

/** Tokens come straight from Google over TLS, so the signature doesn't need checking. */
const readClaims = (idToken: string): IdClaims =>
  JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());

export async function exchangeCode(req: Request, code: string): Promise<GoogleSession | 'scope' | null> {
  const res = await requestToken({ code, redirect_uri: callbackUrl(req), grant_type: 'authorization_code' });
  const reply = await readReply(res);
  if (!res.ok || !reply.id_token) return null;
  if (!coversDrive(reply.scope)) return 'scope';
  if (!reply.refresh_token) return null;
  const { sub, email, name, picture } = readClaims(reply.id_token);
  return {
    refreshToken: reply.refresh_token,
    sub,
    email: email ?? '',
    name,
    picture: picture?.startsWith('https://') ? picture : undefined,
  };
}

/** A short-lived Drive token. 'revoked' means the person has to sign in again. */
export async function accessToken(
  refreshToken: string,
): Promise<{ accessToken: string; expiresIn: number } | 'revoked' | null> {
  try {
    const res = await requestToken({ refresh_token: refreshToken, grant_type: 'refresh_token' });
    const reply = await readReply(res);
    // Sign-ins from before the hidden folder was used don't cover it, so they have to be renewed too.
    if (reply.error === 'invalid_grant' || (reply.scope && !coversDrive(reply.scope))) return 'revoked';
    if (!res.ok || !reply.access_token) return null;
    return { accessToken: reply.access_token, expiresIn: reply.expires_in ?? 3600 };
  } catch {
    return null;
  }
}
