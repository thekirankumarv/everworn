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

interface Grant extends GoogleSession {
  client: string;
  aud: string;
}

export const issuer = (req: Request) => new URL(req.url).origin;
export const resource = (req: Request) => `${issuer(req)}/api/mcp`;
const digest = (text: string) => createHash('sha256').update(text).digest('base64url');

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const CALLBACKS = [
  /^https:\/\/claude\.(ai|com)\/api\/mcp\/auth_callback$/,
  /^https:\/\/chatgpt\.com\/(connector\/oauth\/[\w-]+|connector_platform_oauth_redirect)$/,
];
const ORIGINS = ['https://claude.ai', 'https://claude.com', 'https://chatgpt.com'];
const onThisComputer = (url: URL) => url.protocol === 'http:' && LOOPBACK.includes(url.hostname);
const forAnotherAddress = (req: Request, target: string | null) =>
  !!target && target.replace(/\/$/, '') !== resource(req);

export const allowedOrigin = (origin: string) =>
  ORIGINS.includes(origin) || (URL.canParse(origin) && onThisComputer(new URL(origin)));

/** Codes are only ever sent to Claude, ChatGPT or an app on the person's own computer. */
export function allowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > 500 || !URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.username || url.password || url.hash) return false;
  return CALLBACKS.some((pattern) => pattern.test(uri)) || onThisComputer(url);
}

/** Exact match, except that apps on the person's computer may use any port. */
function matches(registered: string, given: string) {
  if (registered === given) return true;
  const a = new URL(registered);
  const b = new URL(given);
  return (
    onThisComputer(a) &&
    b.protocol === 'http:' &&
    a.hostname === b.hostname &&
    a.pathname === b.pathname &&
    a.search === b.search
  );
}

const DEFAULT_NAME = 'An AI app';

function cleanName(name: unknown) {
  if (typeof name !== 'string') return DEFAULT_NAME;
  const allowed = name.replace(/[^\p{L}\p{N} .()-]/gu, '');
  return allowed.trim().slice(0, 40) || DEFAULT_NAME;
}

export async function register(body: { redirect_uris?: unknown; client_name?: unknown }) {
  const redirects = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  if (!redirects.length || redirects.length > 5 || !redirects.every(allowedRedirect)) return null;
  const name = cleanName(body.client_name);
  return {
    client_id: await seal('client', { name, redirects } satisfies Client, 365 * DAY),
    client_name: name,
    redirect_uris: redirects,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
}

/** Checks a connection request. A string is an error that must not be sent to the redirect address. */
export async function readRequest(req: Request): Promise<ConnectRequest | string> {
  const query = new URL(req.url).searchParams;
  const id = query.get('client_id') ?? '';
  const client = await unseal<Client>('client', id);
  if (!client) return 'This connection link is no longer valid. Remove Everworn from your AI app and add it again.';

  const redirect = query.get('redirect_uri') ?? client.redirects[0];
  if (!allowedRedirect(redirect) || !client.redirects.some((registered) => matches(registered, redirect))) {
    return 'This connection link doesn’t match the app that made it.';
  }

  const challenge = query.get('code_challenge') ?? '';
  const usesPkce = query.get('code_challenge_method') === 'S256' && /^[\w-]{43}$/.test(challenge);
  if (query.get('response_type') !== 'code' || !usesPkce) {
    return 'This app didn’t ask to connect in a secure way, so Everworn stopped it.';
  }
  if (forAnotherAddress(req, query.get('resource'))) return 'This connection link was made for a different address.';
  return { client: digest(id), name: client.name, redirect, challenge, state: query.get('state')?.slice(0, 1000) };
}

/** Where to send the browser once Google has answered. Null when the approval is missing or too old. */
export async function finishConnection(req: Request, approved: string, who: GoogleSession | null) {
  const request = await unseal<ConnectRequest>('approved', approved);
  if (!request) return null;
  const { client, redirect, challenge, state } = request;
  const to = new URL(redirect);
  if (who) {
    const code: Code = { ...who, client, redirect, challenge, aud: resource(req) };
    to.searchParams.set('code', await seal('code', code, 120));
  } else {
    to.searchParams.set('error', 'access_denied');
  }
  if (state) to.searchParams.set('state', state);
  to.searchParams.set('iss', issuer(req));
  return to;
}

const issue = async (grant: Grant) => ({
  access_token: await seal('access', grant, HOUR),
  token_type: 'Bearer',
  expires_in: HOUR,
  refresh_token: await seal('refresh', grant, 90 * DAY),
  scope: SCOPE,
});

async function redeemCode(req: Request, form: URLSearchParams, client: string) {
  const code = await unseal<Code>('code', form.get('code'));
  if (!code || code.client !== client || code.aud !== resource(req)) return 'invalid_grant';
  if (form.get('redirect_uri') !== code.redirect) return 'invalid_grant';
  const verifier = form.get('code_verifier') ?? '';
  if (!/^[\w.~-]{43,128}$/.test(verifier) || digest(verifier) !== code.challenge) return 'invalid_grant';
  return issue({ refreshToken: code.refreshToken, sub: code.sub, email: code.email, client, aud: code.aud });
}

async function renew(req: Request, form: URLSearchParams, client: string) {
  const grant = await unseal<Grant>('refresh', form.get('refresh_token'));
  if (!grant || grant.client !== client || grant.aud !== resource(req)) return 'invalid_grant';
  const google = await accessToken(grant.refreshToken);
  if (google === 'revoked') return 'invalid_grant';
  return google ? issue(grant) : 'temporarily_unavailable';
}

/** The token endpoint. A string is an OAuth error code. */
export async function exchange(req: Request, form: URLSearchParams) {
  if (forAnotherAddress(req, form.get('resource'))) return 'invalid_target';
  const client = digest(form.get('client_id') ?? '');
  const type = form.get('grant_type');
  if (type === 'authorization_code') return redeemCode(req, form, client);
  if (type === 'refresh_token') return renew(req, form, client);
  return 'unsupported_grant_type';
}

export async function authorise(req: Request): Promise<Grant | null> {
  const [, bearer] = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '') ?? [];
  const grant = await unseal<Grant>('access', bearer);
  return grant?.aud === resource(req) ? grant : null;
}
