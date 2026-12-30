import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as callback } from '@/app/api/auth/callback/route';
import { GET as start } from '@/app/api/auth/start/route';
import { GET as status } from '@/app/api/auth/status/route';
import { POST as browserToken } from '@/app/api/auth/token/route';
import { POST as mcp } from '@/app/api/mcp/route';
import { GET as consent, POST as answer } from '@/app/api/oauth/authorize/route';
import { POST as register } from '@/app/api/oauth/register/route';
import { POST as token } from '@/app/api/oauth/token/route';
import { FakeGoogle } from '@/test/google';
import type { StoredItem } from '../db';
import { createDrive } from '../drive';
import { emptyWardrobe } from '../merge';
import { safeReturn } from './google';
import { allowedRedirect } from './oauth';
import { seal, unseal } from './seal';

const AT = 'https://everworn.test';
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'v'.repeat(50);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const item = (id: string, over: Partial<StoredItem> = {}): StoredItem => ({
  id,
  name: id,
  category: 'top',
  kind: 'shirt',
  colour: '#112233',
  pattern: 'plain',
  fabric: 'cotton',
  seasons: ['summer'],
  occasions: ['casual'],
  favourite: false,
  inLaundry: false,
  worn: [],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

let google: FakeGoogle;
beforeEach(async () => {
  vi.stubEnv('GOOGLE_CLIENT_ID', 'id');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
  vi.stubEnv('SESSION_SECRET', 's'.repeat(40));
  google = new FakeGoogle();
  vi.stubGlobal('fetch', google.fetch);
  await createDrive(async () => 'drive-token').write(
    {
      ...emptyWardrobe(),
      items: [
        item('shirt'),
        item('jeans', { category: 'bottom', kind: 'jeans' }),
        item('old', { deletedAt: '2026-01-02' }),
      ],
    },
    null,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const cookies = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
const signUp = async (redirect = CLAUDE) => {
  const body = JSON.stringify({ client_name: 'Claude<script>', redirect_uris: [redirect] });
  const registered = await register(new Request(`${AT}/api/oauth/register`, { method: 'POST', body }));
  const { client_id } = (await registered.json()) as { client_id: string };
  return client_id;
};
const ask = (client: string, over: Record<string, string> = {}) => {
  const query = new URLSearchParams({
    client_id: client,
    redirect_uri: CLAUDE,
    response_type: 'code',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    state: 'xyz',
    resource: `${AT}/api/mcp`,
    ...over,
  });
  return consent(new Request(`${AT}/api/oauth/authorize?${query}`));
};
const press = async (shown: Response, cookie: string, origin = AT, value = 'yes') => {
  const request = /name="request" value="([^"]+)"/.exec(await shown.text())![1];
  return answer(
    new Request(`${AT}/api/oauth/authorize`, {
      method: 'POST',
      headers: { origin, cookie },
      body: new URLSearchParams({ request, answer: value }),
    }),
  );
};
const fromGoogle = (left: Response, query = 'code=g') => {
  const state = new URL(left.headers.get('location')!).searchParams.get('state');
  const headers = { cookie: cookies(left) };
  return callback(new Request(`${AT}/api/auth/callback?state=${state}&${query}`, { headers }));
};
const swap = (form: Record<string, string>) =>
  token(new Request(`${AT}/api/oauth/token`, { method: 'POST', body: new URLSearchParams(form) }));

async function connect() {
  const client = await signUp();
  const shown = await ask(client);
  const back = await fromGoogle(await press(shown.clone(), cookies(shown)));
  const to = new URL(back.headers.get('location')!);
  return { client, to, code: to.searchParams.get('code')! };
}

const trade = (client: string, code: string, over: Record<string, string> = {}) =>
  swap({
    grant_type: 'authorization_code',
    client_id: client,
    code,
    redirect_uri: CLAUDE,
    code_verifier: VERIFIER,
    ...over,
  });

async function signedIn() {
  const { client, code } = await connect();
  const traded = await trade(client, code);
  const tokens = (await traded.json()) as { access_token: string; refresh_token: string };
  return { client, ...tokens };
}

const rpc = (bearer: string | null, method: string, params: object = {}, headers: Record<string, string> = {}) =>
  mcp(
    new Request(`${AT}/api/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
        ...(bearer && { authorization: `Bearer ${bearer}` }),
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }),
  );
const body = async (r: Response) => {
  const t = await r.text();
  return JSON.parse(t.startsWith('{') ? t : /^data: (.+)$/m.exec(t)![1]);
};
const use = async (bearer: string, name: string, args: object = {}) => {
  const { result, error } = await body(await rpc(bearer, 'tools/call', { name, arguments: args }));
  if (error) return { error: true, text: error.message as string };
  return { error: !!result.isError, text: result.content[0].text as string, content: result.content };
};

describe('browser sign-in', () => {
  it('keeps the Google token sealed in a cookie the page cannot read', async () => {
    const left = await start(new Request(`${AT}/api/auth/start?return=/settings`));
    const back = await fromGoogle(left);
    expect(back.headers.get('location')).toBe(`${AT}/settings?drive=ok`);
    const session = back.headers.getSetCookie().find((c) => c.startsWith('ew_session'))!;
    expect(session).toContain('HttpOnly');
    expect(session).not.toContain('google-refresh');
    const t = await browserToken(
      new Request(`${AT}/api/auth/token`, { method: 'POST', headers: { cookie: session.split(';')[0] } }),
    );
    expect(await t.json()).toMatchObject({
      accessToken: 'drive-token',
      sub: 'person-1',
      name: 'Asha Rao',
      picture: 'https://lh3.googleusercontent.com/a/person',
    });
    expect(t.headers.getSetCookie()).toEqual([]);
  });
  const browser = (session: object, path: string, method = 'GET') =>
    seal('session', session, 60).then(
      (v) => new Request(`${AT}/api/auth/${path}`, { method, headers: { cookie: `ew_session=${v}` } }),
    );
  const kept = (r: Response) =>
    unseal<{ refreshToken: string; email: string }>(
      'session',
      r.headers.getSetCookie()[0]?.split(';')[0].slice('ew_session='.length),
    );
  const asha = { refreshToken: 'x', sub: 'person-1', email: 'person@example.com', name: 'Asha Rao' };
  it('renews the sign-in while the app is being used', async () => {
    const r = await browserToken(await browser({ ...asha, at: Date.now() - 8 * 86_400_000 }, 'token', 'POST'));
    expect(r.headers.getSetCookie()[0]).toContain(`Max-Age=${365 * 86_400}`);
    expect(await kept(r)).toMatchObject(asha);
  });
  it('remembers who to continue as after Google ends the sign-in', async () => {
    google.revoked = true;
    const r = await browserToken(await browser(asha, 'token', 'POST'));
    expect(r.status).toBe(401);
    const left = await kept(r);
    expect(left).toMatchObject({ refreshToken: '', email: asha.email });
    const seen = await (await status(await browser(left!, 'status'))).json();
    expect(seen).toMatchObject({ available: true, known: { name: 'Asha Rao', email: asha.email } });
    expect(JSON.stringify(seen)).not.toContain('refreshToken');
    const go = async (path: string) =>
      new URL((await start(await browser(left!, path))).headers.get('location')!).searchParams;
    expect((await go('start')).get('login_hint')).toBe(asha.email);
    expect((await go('start?choose=1')).get('login_hint')).toBeNull();
    expect((await go('start?choose=1')).get('prompt')).toBe('select_account consent');
  });
  it('asks for a new sign-in when the old one doesn’t cover the hidden folder', async () => {
    google.scope = 'openid email https://www.googleapis.com/auth/drive.file';
    const r = await browserToken(await browser(asha, 'token', 'POST'));
    expect(r.status).toBe(401);
    expect(await kept(r)).toMatchObject({ refreshToken: '', email: asha.email });
  });
  it('asks for a profile only when signing in to Everworn itself', async () => {
    const shown = await ask(await signUp());
    const scopes = async (r: Response) => new URL(r.headers.get('location')!).searchParams.get('scope');
    expect(await scopes(await press(shown.clone(), cookies(shown)))).not.toContain('profile');
    expect(await scopes(await start(new Request(`${AT}/api/auth/start`)))).toContain('profile');
  });
  it('refuses a sign-in this browser did not start, and never leaves the site', async () => {
    const r = await callback(
      new Request(`${AT}/api/auth/callback?state=forged&code=g`, {
        headers: { cookie: 'ew_state=%7B%22state%22%3A%22real%22%2C%22back%22%3A%22%2F%2Fevil.test%22%7D' },
      }),
    );
    expect(r.headers.get('location')).toBe(`${AT}/?drive=failed`);
    expect(r.headers.getSetCookie().some((c) => c.startsWith('ew_session'))).toBe(false);
  });
  it.each(['/\t/evil.test', '/\n/evil.test', '/\t\\evil.test', '//evil.test', '/\\evil.test', 'https://evil.test'])(
    'keeps %j on this site',
    (p) => {
      expect(new URL(safeReturn(p), AT).origin).toBe(AT);
      expect(safeReturn('/settings?a=1')).toBe('/settings?a=1');
    },
  );
  it('explains a missing Drive permission and a revoked sign-in', async () => {
    google.scope = 'openid email';
    expect((await fromGoogle(await start(new Request(`${AT}/api/auth/start`)))).headers.get('location')).toBe(
      `${AT}/?drive=scope`,
    );
    google.revoked = true;
    const cookie = `ew_session=${await seal('session', { refreshToken: 'x', sub: '1', email: '' }, 60)}`;
    expect(
      (await browserToken(new Request(`${AT}/api/auth/token`, { method: 'POST', headers: { cookie } }))).status,
    ).toBe(401);
  });
});

describe('connecting an AI app', () => {
  it('only accepts known apps and the person’s own computer', () => {
    expect(
      [
        'https://claude.ai/api/mcp/auth_callback',
        'https://chatgpt.com/connector/oauth/abc',
        'http://localhost:3118/callback',
      ].every(allowedRedirect),
    ).toBe(true);
    expect(
      [
        'https://evil.test/cb',
        'https://claude.ai.evil.test/',
        'https://claude.ai@evil.test/',
        'http://claude.ai/',
        'javascript:alert(1)',
        'https://claude.ai:8443/x',
        'https://claude.ai/share/x',
        'https://claude.ai/api/mcp/auth_callback?next=//evil.test',
        'https://chatgpt.com/connector/oauth/../../x',
        null,
      ].some(allowedRedirect),
    ).toBe(false);
  });
  it('connects, returning the state and issuer', async () => {
    const { client, to, code } = await connect();
    expect(to.origin + to.pathname).toBe(CLAUDE);
    expect([to.searchParams.get('state'), to.searchParams.get('iss')]).toEqual(['xyz', AT]);
    const r = await trade(client, code);
    expect(r.status).toBe(200);
    expect(JSON.stringify(await r.json())).not.toContain('google-refresh');
  });
  it('escapes the app name and blocks framing on the permission page', async () => {
    const r = await ask(await signUp());
    expect(await r.clone().text()).not.toContain('<script');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
  it.each<Record<string, string>>([
    { redirect_uri: 'https://claude.ai/other' },
    { code_challenge_method: 'plain' },
    { code_challenge: '' },
    { resource: 'https://other.test/api/mcp' },
    { client_id: 'made-up' },
  ])('stops a bad request without redirecting: %o', async (over) => {
    const r = await ask(await signUp(), over);
    expect(r.status).toBe(400);
    expect(r.headers.get('location')).toBeNull();
  });
  it('lets a local app use any port', async () => {
    expect(
      (await ask(await signUp('http://localhost/callback'), { redirect_uri: 'http://localhost:4711/callback' })).status,
    ).toBe(200);
  });
  it('ignores approval from another site or another browser', async () => {
    const shown = await ask(await signUp());
    expect((await press(shown.clone(), '')).status).toBe(400);
    expect((await press(shown.clone(), 'ew_consent=other')).status).toBe(400);
    expect((await press(shown.clone(), cookies(shown), 'https://evil.test')).status).toBe(400);
  });
  it('tells the app when the person says no', async () => {
    const shown = await ask(await signUp());
    expect(
      new URL((await press(shown.clone(), cookies(shown), AT, 'no')).headers.get('location')!).searchParams.get(
        'error',
      ),
    ).toBe('access_denied');
    const left = await press(shown.clone(), cookies(shown));
    expect((await fromGoogle(left, 'error=access_denied')).headers.get('location')).toContain('error=access_denied');
  });
  it('refuses a stolen code or a token used for the wrong thing', async () => {
    const { client, code } = await connect();
    expect((await trade(client, code, { code_verifier: 'w'.repeat(50) })).status).toBe(400);
    expect((await trade(await signUp(), code)).status).toBe(400);
    expect((await trade(client, code, { redirect_uri: 'https://claude.ai/x' })).status).toBe(400);
    const t = (await (await trade(client, code)).json()) as { access_token: string; refresh_token: string };
    expect((await rpc(t.refresh_token, 'tools/list')).status).toBe(401);
    expect((await rpc(code, 'tools/list')).status).toBe(401);
    expect(await unseal('session', t.access_token)).toBeNull();
  });
  it('lets codes run out', async () => {
    const { client, code } = await connect();
    vi.useFakeTimers({ now: Date.now() + 130_000, toFake: ['Date'] });
    expect((await trade(client, code)).status).toBe(400);
    vi.useRealTimers();
  });
  it('renews access until Google access is removed', async () => {
    const { client, refresh_token } = await signedIn();
    const renew = () => swap({ grant_type: 'refresh_token', client_id: client, refresh_token });
    expect((await renew()).status).toBe(200);
    google.revoked = true;
    expect(await (await renew()).json()).toEqual({ error: 'invalid_grant' });
  });
});

describe('the wardrobe tools', () => {
  it('asks for sign-in and turns away other sites', async () => {
    const r = await rpc(null, 'tools/list');
    expect(r.status).toBe(401);
    expect(r.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${AT}/.well-known/oauth-protected-resource/api/mcp", scope="wardrobe"`,
    );
    expect((await rpc(null, 'tools/list', {}, { origin: 'https://evil.test' })).status).toBe(403);
  });
  it('lists every tool with a title and hints', async () => {
    const { access_token } = await signedIn();
    const { tools } = (await body(await rpc(access_token, 'tools/list'))).result as {
      tools: { name: string; title: string; annotations: object }[];
    };
    expect(tools).toHaveLength(12);
    expect(tools.every((t) => t.title && 'readOnlyHint' in t.annotations)).toBe(true);
  });
  it('speaks the newest protocol version too', async () => {
    const { access_token } = await signedIn();
    const v = '2026-07-28';
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': v,
      'io.modelcontextprotocol/clientInfo': { name: 't', version: '1' },
      'io.modelcontextprotocol/clientCapabilities': {},
    };
    const r = await rpc(
      access_token,
      'tools/call',
      { name: 'search_wardrobe', arguments: { query: 'jeans' }, _meta },
      { 'mcp-protocol-version': v, 'mcp-method': 'tools/call', 'mcp-name': 'search_wardrobe' },
    );
    expect(r.status).toBe(200);
    expect(JSON.parse((await body(r)).result.content[0].text).total).toBe(1);
  });
  it('finds, edits and wears pieces', async () => {
    const { access_token: t } = await signedIn();
    expect(JSON.parse((await use(t, 'search_wardrobe')).text).total).toBe(2);
    await use(t, 'update_piece', { id: 'shirt', name: 'Navy shirt', in_laundry: true });
    await use(t, 'mark_worn', { ids: ['shirt'], date: '2026-03-02' });
    const saved = google.wardrobe().items.find((i: StoredItem) => i.id === 'shirt');
    expect(saved).toMatchObject({ name: 'Navy shirt', inLaundry: true, worn: ['2026-03-02'], fabric: 'cotton' });
    expect(saved.updatedAt > '2026-01-01T00:00:00.000Z').toBe(true);
  });
  it('explains wrong ids and bad values without changing anything', async () => {
    const { access_token: t } = await signedIn();
    const before = JSON.stringify(google.wardrobe());
    expect(await use(t, 'save_look', { name: 'x', ids: ['shirt', 'nope'] })).toMatchObject({
      error: true,
      text: expect.stringContaining('nope'),
    });
    expect((await use(t, 'update_piece', { id: 'old', name: 'x' })).text).toContain('bin');
    expect((await use(t, 'update_piece', { id: 'shirt', category: 'hat' })).error).toBe(true);
    expect((await use(t, 'mark_worn', { ids: ['shirt'], date: 'today' })).error).toBe(true);
    expect(JSON.stringify(google.wardrobe())).toBe(before);
  });
  it('bins and restores, but never deletes', async () => {
    const { access_token: t } = await signedIn();
    await use(t, 'move_to_bin', { ids: ['shirt'] });
    expect(google.wardrobe().items).toHaveLength(3);
    await use(t, 'restore_from_bin', { ids: ['shirt', 'old'] });
    expect(google.wardrobe().items.some((i: StoredItem) => i.deletedAt)).toBe(false);
  });
  it('makes looks, day plans and trips', async () => {
    const { access_token: t } = await signedIn();
    expect(
      JSON.parse((await use(t, 'suggest_outfits', { occasion: 'casual', season: 'summer' })).text).looks[0],
    ).toHaveLength(2);
    await use(t, 'save_look', { name: 'Easy', ids: ['shirt', 'jeans'] });
    await use(t, 'plan_day', { date: '2027-01-04', ids: ['shirt', 'jeans'] });
    await use(t, 'plan_day', { date: '2027-01-04', ids: ['jeans'] });
    await use(t, 'plan_trip', {
      destination: 'Coorg',
      start: '2027-02-01',
      days: 2,
      season: 'summer',
      occasions: ['casual'],
      extras: ['umbrella'],
    });
    const w = google.wardrobe();
    expect([w.looks.length, w.plans.length, w.trips[0].plan.length]).toEqual([1, 1, 2]);
    expect(w.plans[0].itemIds).toEqual(['jeans']);
    expect(JSON.parse((await use(t, 'list_plans')).text).trips[0].extras).toEqual(['umbrella']);
    expect((await use(t, 'wardrobe_insights', { today: '2027-01-01' })).error).toBe(false);
  });
  it('shows a photo', async () => {
    const { access_token: t } = await signedIn();
    await createDrive(async () => 'drive-token').upload('shirt', 'cutout', new Blob(['pic'], { type: 'image/webp' }));
    expect((await use(t, 'see_piece', { id: 'shirt' })).content[1]).toMatchObject({
      type: 'image',
      data: Buffer.from('pic').toString('base64'),
      mimeType: 'image/webp',
    });
  });
});
