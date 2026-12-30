import { createHash } from 'node:crypto';
import { accessToken, type GoogleSession } from './google';
import { seal, unseal } from './seal';

export const SCOPE = 'wardrobe';
const HOUR = 3600;
const DAY = 24 * HOUR;

interface Client {
  name: string;
  redirects: string[];
}

export interface ConnectRequest {
  client: string;
  name: string;
  redirect: string;
  challenge: string;
  state?: string;
}

interface Code extends GoogleSession {
  client: string;
  redirect: string;
  challenge: string;
  aud: string;
}

export interface Grant extends GoogleSession {
  client: string;
  aud: string;
}

export const issuer = (req: Request) => new URL(req.url).origin;
export const resource = (req: Request) => `${issuer(req)}/api/mcp`;
const digest = (s: string) => createHash('sha256').update(s).digest('base64url');

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const CALLBACKS = [/^https:\/\/claude\.(ai|com)\/api\/mcp\/auth_callback$/, /^https:\/\/chatgpt\.com\/(connector\/oauth\/[\w-]+|connector_platform_oauth_redirect)$/];
const ORIGINS = ['https://claude.ai', 'https://claude.com', 'https://chatgpt.com'];
const onThisComputer = (u: URL) => u.protocol === 'http:' && LOOPBACK.includes(u.hostname);

/** Whether a web page at this origin may call the connector. */
export const allowedOrigin = (origin: string) => ORIGINS.includes(origin) || (URL.canParse(origin) && onThisComputer(new URL(origin)));

/** Codes are only ever sent to Claude, ChatGPT or an app on the person's own computer. */
export function allowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > 500 || !URL.canParse(uri)) return false;
  const u = new URL(uri);
  if (u.username || u.password || u.hash) return false;
  return CALLBACKS.some((c) => c.test(uri)) || onThisComputer(u);
}

/** Exact match, except that apps on the person's computer may use any port. */
function matches(registered: string, given: string) {
  if (registered === given) return true;
  const [a, b] = [new URL(registered), new URL(given)];
  return a.protocol === 'http:' && LOOPBACK.includes(a.hostname) && b.protocol === 'http:' && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

export async function register(body: { redirect_uris?: unknown; client_name?: unknown }) {
  const redirects = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  if (!redirects.length || redirects.length > 5 || !redirects.every(allowedRedirect)) return null;
  const name = typeof body.client_name === 'string' ? body.client_name.replace(/[^\p{L}\p{N} .()-]/gu, '').trim().slice(0, 40) : '';
  return { client_id: await seal('client', { name: name || 'An AI app', redirects } satisfies Client, 365 * DAY), client_name: name || 'An AI app', redirect_uris: redirects, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
}

/** Checks a connection request. A string is an error that must not be sent to the redirect address. */
export async function readRequest(req: Request): Promise<ConnectRequest | string> {
  const q = new URL(req.url).searchParams;
  const id = q.get('client_id') ?? '';
  const client = await unseal<Client>('client', id);
  if (!client) return 'This connection link is no longer valid. Remove Everworn from your AI app and add it again.';
  const redirect = q.get('redirect_uri') ?? client.redirects[0];
  if (!allowedRedirect(redirect) || !client.redirects.some((r) => matches(r, redirect))) return 'This connection link doesn’t match the app that made it.';
  const challenge = q.get('code_challenge') ?? '';
  if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge)) return 'This app didn’t ask to connect in a secure way, so Everworn stopped it.';
  const target = q.get('resource');
  if (target && target.replace(/\/$/, '') !== resource(req)) return 'This connection link was made for a different address.';
  return { client: digest(id), name: client.name, redirect, challenge, state: q.get('state')?.slice(0, 1000) };
}

/** Where to send the browser once Google has answered. Null when the approval is missing or too old. */
export async function finishConnection(req: Request, approved: string, who: GoogleSession | null) {
  const r = await unseal<ConnectRequest>('approved', approved);
  if (!r) return null;
  const to = new URL(r.redirect);
  if (who) to.searchParams.set('code', await seal('code', { ...who, client: r.client, redirect: r.redirect, challenge: r.challenge, aud: resource(req) } satisfies Code, 120));
  else to.searchParams.set('error', 'access_denied');
  if (r.state) to.searchParams.set('state', r.state);
  to.searchParams.set('iss', issuer(req));
  return to;
}

const issue = async (g: Grant) => ({ access_token: await seal('access', g, HOUR), token_type: 'Bearer', expires_in: HOUR, refresh_token: await seal('refresh', g, 90 * DAY), scope: SCOPE });

/** The token endpoint. A string is an OAuth error code. */
export async function exchange(req: Request, form: URLSearchParams) {
  const client = digest(form.get('client_id') ?? '');
  const target = form.get('resource');
  if (target && target.replace(/\/$/, '') !== resource(req)) return 'invalid_target';

  if (form.get('grant_type') === 'authorization_code') {
    const c = await unseal<Code>('code', form.get('code'));
    const verifier = form.get('code_verifier') ?? '';
    if (!c || c.client !== client || c.aud !== resource(req) || form.get('redirect_uri') !== c.redirect || !/^[\w.~-]{43,128}$/.test(verifier) || digest(verifier) !== c.challenge) return 'invalid_grant';
    return issue({ refreshToken: c.refreshToken, sub: c.sub, email: c.email, client, aud: c.aud });
  }
  if (form.get('grant_type') === 'refresh_token') {
    const g = await unseal<Grant>('refresh', form.get('refresh_token'));
    if (!g || g.client !== client || g.aud !== resource(req)) return 'invalid_grant';
    const t = await accessToken(g.refreshToken);
    if (t === 'revoked') return 'invalid_grant';
    return t ? issue(g) : 'temporarily_unavailable';
  }
  return 'unsupported_grant_type';
}

export async function authorise(req: Request): Promise<Grant | null> {
  const [, bearer] = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '') ?? [];
  const g = await unseal<Grant>('access', bearer);
  return g?.aud === resource(req) ? g : null;
}
