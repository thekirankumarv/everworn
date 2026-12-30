import { createHash } from 'node:crypto';

interface Revision {
  id: string;
  data: Buffer;
  type: string;
}

interface File {
  id: string;
  name: string;
  revisions: Revision[];
}

interface Reply {
  status: number;
  body: string | Buffer;
  type: string;
}

const json = (body: unknown, status = 200): Reply => ({ status, body: JSON.stringify(body), type: 'application/json' });

const contents = (revision?: Revision): Reply =>
  revision ? { status: 200, body: revision.data, type: revision.type } : json({}, 404);

function readUpload(body: Buffer, contentType: string) {
  const edge = /boundary=(.+)$/.exec(contentType)![1];
  const [, details, media] = body.toString('latin1').split(`--${edge}`);
  const afterHeaders = (part: string) => part.slice(part.indexOf('\r\n\r\n') + 4);
  return {
    meta: JSON.parse(Buffer.from(afterHeaders(details).trimEnd(), 'latin1').toString()) as {
      name: string;
      parents?: string[];
    },
    type: /Content-Type: (.+)\r/.exec(media)![1],
    data: Buffer.from(afterHeaders(media).slice(0, -2), 'latin1'),
  };
}

/** An in-memory copy of the parts of Google sign-in and Drive that Everworn uses. */
export class FakeGoogle {
  files: File[] = [];
  revoked = false;
  givesRevisions = true;
  scope = 'openid email https://www.googleapis.com/auth/drive.appdata';
  sub = 'person-1';
  email = 'person@example.com';
  name = 'Asha Rao';
  picture = 'https://lh3.googleusercontent.com/a/person';
  /** Runs just before a save lands, to act out another device saving at the same moment. */
  beforeSave?: () => void;
  private count = 0;

  private next = (prefix: string) => `${prefix}${++this.count}`;
  find = (what: 'wardrobe' | 'photo') => this.files.filter((f) => f.name.startsWith(what));
  wardrobe = () => JSON.parse(this.find('wardrobe')[0].revisions.at(-1)!.data.toString());

  save(data: string, type = 'application/json') {
    this.find('wardrobe')[0].revisions.push({ id: this.next('r'), data: Buffer.from(data), type });
  }

  handle(method: string, address: string, headers: Record<string, string>, body: Buffer): Reply {
    const url = new URL(address);
    if (url.host === 'oauth2.googleapis.com') return this.grantToken(new URLSearchParams(body.toString()));
    if (headers.authorization !== 'Bearer drive-token') return json({}, 401);

    const [, id, revisions, revisionId] =
      /\/files(?:\/([^/]+))?(?:\/(revisions)(?:\/([^/]+))?)?$/.exec(url.pathname) ?? [];
    if (!id) return method === 'GET' ? this.list(url.searchParams) : this.create(body, headers['content-type']);

    const file = this.files.find((f) => f.id === id);
    if (!file) return json({}, 404);
    if (revisionId) return contents(file.revisions.find((r) => r.id === revisionId));
    if (revisions) return json({ revisions: file.revisions.map((r) => ({ id: r.id })) });
    if (method === 'DELETE') {
      this.files = this.files.filter((f) => f !== file);
      return { status: 204, body: '', type: 'application/json' };
    }
    if (method === 'GET') {
      return url.searchParams.get('alt') === 'media' ? contents(file.revisions.at(-1)) : json(this.describe(file));
    }
    const beforeSave = this.beforeSave;
    this.beforeSave = undefined;
    beforeSave?.();
    file.revisions.push({ id: this.next('r'), data: body, type: headers['content-type'] });
    return json(this.describe(file));
  }

  private grantToken(form: URLSearchParams): Reply {
    if (this.revoked) return json({ error: 'invalid_grant' }, 400);
    if (form.get('grant_type') === 'refresh_token') {
      return json({ access_token: 'drive-token', expires_in: 3600, scope: this.scope });
    }
    const { sub, email, name, picture } = this;
    const claims = Buffer.from(JSON.stringify({ sub, email, name, picture })).toString('base64url');
    return json({
      access_token: 'drive-token',
      refresh_token: `google-refresh-${sub}`,
      id_token: `h.${claims}.s`,
      scope: this.scope,
    });
  }

  private describe(file: File) {
    const latest = file.revisions.at(-1);
    return {
      id: file.id,
      headRevisionId: this.givesRevisions ? latest?.id : undefined,
      md5Checksum: createHash('md5')
        .update(latest?.data ?? '')
        .digest('hex'),
      name: file.name,
    };
  }

  private list(query: URLSearchParams): Reply {
    // Without this, Drive looks in the visible files, where there is nothing to find.
    if (query.get('spaces') !== 'appDataFolder') return json({ files: [] });
    const name = /^name = '(.+)'$/.exec(query.get('q') ?? '')?.[1];
    const found = this.files.filter((file) => !name || file.name === name);
    return json({ files: found.map((file) => this.describe(file)) });
  }

  private create(body: Buffer, contentType: string): Reply {
    const { meta, type, data } = readUpload(body, contentType);
    if (meta.parents?.join() !== 'appDataFolder') return json({}, 400);
    const file: File = { id: this.next('f'), name: meta.name, revisions: [{ id: this.next('r'), data, type }] };
    this.files.push(file);
    return json(this.describe(file));
  }

  fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const body = Buffer.from(await req.arrayBuffer());
    const reply = this.handle(req.method, req.url, Object.fromEntries(req.headers), body);
    const sent = typeof reply.body === 'string' ? reply.body : new Uint8Array(reply.body);
    return new Response(reply.status === 204 ? null : sent, {
      status: reply.status,
      headers: { 'Content-Type': reply.type },
    });
  };
}
