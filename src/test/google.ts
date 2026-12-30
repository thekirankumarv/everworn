import { createHash } from 'node:crypto';

/** An in-memory copy of the parts of Google sign-in and Drive that Everworn uses. */
interface File {
  id: string;
  name: string;
  revisions: { id: string; data: Buffer; type: string }[];
}

export interface Reply {
  status: number;
  body: string | Buffer;
  type: string;
}

const json = (body: unknown, status = 200): Reply => ({ status, body: JSON.stringify(body), type: 'application/json' });

export class FakeGoogle {
  files: File[] = [];
  revoked = false;
  /** Whether Drive reports a revision for each file. */
  givesRevisions = true;
  scope = 'openid email https://www.googleapis.com/auth/drive.appdata';
  sub = 'person-1';
  email = 'person@example.com';
  name = 'Asha Rao';
  picture = 'https://lh3.googleusercontent.com/a/person';
  /** Runs just before a save lands, to act out another device saving at the same moment. */
  beforeSave?: () => void;
  private n = 0;

  private next = (p: string) => `${p}${++this.n}`;
  find = (what: 'wardrobe' | 'photo') => this.files.filter((f) => f.name.startsWith(what));
  wardrobe = () => JSON.parse(this.find('wardrobe')[0].revisions.at(-1)!.data.toString());
  save(data: string, type = 'application/json') {
    this.find('wardrobe')[0].revisions.push({ id: this.next('r'), data: Buffer.from(data), type });
  }

  handle(method: string, address: string, headers: Record<string, string>, body: Buffer): Reply {
    const url = new URL(address);
    if (url.host === 'oauth2.googleapis.com') {
      const form = new URLSearchParams(body.toString());
      if (this.revoked) return json({ error: 'invalid_grant' }, 400);
      if (form.get('grant_type') === 'refresh_token') return json({ access_token: 'drive-token', expires_in: 3600, scope: this.scope });
      const claims = Buffer.from(JSON.stringify({ sub: this.sub, email: this.email, name: this.name, picture: this.picture })).toString('base64url');
      return json({ access_token: 'drive-token', refresh_token: `google-refresh-${this.sub}`, id_token: `h.${claims}.s`, scope: this.scope });
    }
    if (headers.authorization !== 'Bearer drive-token') return json({}, 401);
    const [, id, revisions, rev] = /\/files(?:\/([^/]+))?(?:\/(revisions)(?:\/([^/]+))?)?$/.exec(url.pathname) ?? [];
    const media = url.searchParams.get('alt') === 'media';
    const view = (f: File) => ({ id: f.id, headRevisionId: this.givesRevisions ? f.revisions.at(-1)?.id : undefined, md5Checksum: createHash('md5').update(f.revisions.at(-1)?.data ?? '').digest('hex'), name: f.name });
    const raw = (r?: File['revisions'][number]): Reply => (r ? { status: 200, body: r.data, type: r.type } : json({}, 404));

    const named = /^name = '(.+)'$/.exec(url.searchParams.get('q') ?? '')?.[1];
    // Without this, Drive looks in the visible files, where there is nothing to find.
    if (!id && method === 'GET') return json({ files: url.searchParams.get('spaces') === 'appDataFolder' ? this.files.filter((f) => !named || f.name === named).map(view) : [] });
    if (!id) {
      const file: File = { id: this.next('f'), name: '', revisions: [] };
      const edge = /boundary=(.+)$/.exec(headers['content-type'])?.[1];
      let meta: { name: string; parents?: string[] };
      if (edge) {
        const text = body.toString('latin1');
        const [, first, second] = text.split(`--${edge}`);
        meta = JSON.parse(Buffer.from(first.slice(first.indexOf('\r\n\r\n') + 4).trimEnd(), 'latin1').toString());
        file.revisions.push({ id: this.next('r'), type: /Content-Type: (.+)\r/.exec(second)![1], data: Buffer.from(second.slice(second.indexOf('\r\n\r\n') + 4, -2), 'latin1') });
      } else meta = JSON.parse(body.toString());
      if (meta.parents?.join() !== 'appDataFolder') return json({}, 400);
      file.name = meta.name;
      this.files.push(file);
      return json(view(file));
    }
    const file = this.files.find((f) => f.id === id);
    if (!file) return json({}, 404);
    if (revisions) return rev ? raw(file.revisions.find((r) => r.id === rev)) : json({ revisions: file.revisions.map((r) => ({ id: r.id })) });
    if (method === 'DELETE') {
      this.files = this.files.filter((f) => f !== file);
      return { status: 204, body: '', type: 'application/json' };
    }
    if (method === 'GET') return media ? raw(file.revisions.at(-1)) : json(view(file));
    if (url.pathname.startsWith('/upload/')) {
      const before = this.beforeSave;
      this.beforeSave = undefined;
      before?.();
      file.revisions.push({ id: this.next('r'), data: body, type: headers['content-type'] });
    } else Object.assign(file, JSON.parse(body.toString()));
    return json(view(file));
  }

  fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const r = this.handle(req.method, req.url, Object.fromEntries(req.headers), Buffer.from(await req.arrayBuffer()));
    return new Response(r.status === 204 ? null : typeof r.body === 'string' ? r.body : new Uint8Array(r.body), { status: r.status, headers: { 'Content-Type': r.type } });
  };
}
