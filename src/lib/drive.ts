import { emptyWardrobe, merge, readWardrobe, type Wardrobe } from './merge';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
/** Drive's hidden folder for this app. Its files never show up in Drive and can't be shared or binned. */
const HIDDEN = 'appDataFolder';
const WARDROBE = 'wardrobe.json';
const PHOTO_NAME = /^photo_(.+)_(cutout|original)$/;

export class SignedOutError extends Error {
  constructor() {
    super('Google Drive needs to be connected again.');
  }
}

export type PhotoKind = 'cutout' | 'original';
type PhotoFiles = Map<string, Partial<Record<PhotoKind, string>>>;

export interface Remote {
  /** Null when this account has no wardrobe yet. */
  read(): Promise<{ wardrobe: Wardrobe; revision: string } | null>;
  /** Saves only if nothing changed since `revision`. False means read again and retry. */
  write(wardrobe: Wardrobe, revision: string | null): Promise<boolean>;
  photos(): Promise<PhotoFiles>;
  upload(id: string, kind: PhotoKind, data: Blob): Promise<void>;
  download(fileId: string): Promise<Blob>;
  /** Hidden files have no bin, so this is permanent. */
  remove(fileId: string): Promise<void>;
  removeAll(): Promise<void>;
}

/** Resolves to a Google access token. `fresh` asks for a new one because the last was refused. */
type TokenSource = (fresh?: boolean) => Promise<string | null>;

interface DriveFile {
  id: string;
  name?: string;
  headRevisionId?: string;
  md5Checksum?: string;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createDrive(token: TokenSource): Remote {
  async function call(url: string, init: RequestInit = {}, tries = 0): Promise<Response> {
    const accessToken = await token(tries === 1);
    if (!accessToken) throw new SignedOutError();
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new Error('Couldn’t reach Google Drive. Everworn will try again when you’re back online.');
    }
    if (res.ok) return res;
    if (res.status === 401) {
      if (tries === 0) return call(url, init, 1);
      throw new SignedOutError();
    }
    const body = await res.text();
    if (/storageQuotaExceeded/.test(body)) {
      throw new Error('Your Google Drive is full. Free up some space, then sync again.');
    }
    const busy = res.status === 429 || res.status >= 500 || /rateLimitExceeded/i.test(body);
    if (busy && tries < 4) {
      await wait(400 * 2 ** tries);
      // A try count of 1 would ask for a fresh token, which only a 401 needs.
      return call(url, init, Math.max(tries + 1, 2));
    }
    throw new Error('Google Drive didn’t accept that. Try again in a minute.');
  }

  const json = async <T>(url: string, init?: RequestInit) => (await (await call(url, init)).json()) as T;

  const contents = async (path: string) => (await call(`${API}/${path}?alt=media`)).text();

  const save = (id: string, wardrobe: Wardrobe, fields: string) =>
    json<DriveFile>(`${UPLOAD}/${id}?uploadType=media&fields=${fields}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wardrobe),
    });

  async function list(q?: string) {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        spaces: HIDDEN,
        fields: 'nextPageToken,files(id,name)',
        orderBy: 'createdTime',
        pageSize: '1000',
        ...(q && { q }),
        ...(pageToken && { pageToken }),
      });
      const page = await json<{ files: DriveFile[]; nextPageToken?: string }>(`${API}?${query}`);
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  /** Tells whether the file changed. The checksum stands in if Drive gives no revision. */
  const stamp = async (id: string) => {
    const file = await json<DriveFile>(`${API}/${id}?fields=headRevisionId,md5Checksum`);
    return file.headRevisionId ?? file.md5Checksum ?? '';
  };

  const wardrobeFile = async () => (await list(`name = '${WARDROBE}'`))[0];

  async function create(name: string, data: Blob) {
    const edge = `everworn${crypto.randomUUID()}`;
    const meta = JSON.stringify({ name, parents: [HIDDEN] });
    const head = [
      `--${edge}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      meta,
      `--${edge}`,
      `Content-Type: ${data.type}`,
      '',
      '',
    ].join('\r\n');
    const body = await new Blob([head, data, `\r\n--${edge}--`]).arrayBuffer();
    return json<DriveFile>(`${UPLOAD}?uploadType=multipart&fields=id,headRevisionId`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${edge}` },
      body,
    });
  }

  /** Writes that landed between our read and our save would be lost, so their content is merged back in. */
  async function rescue(id: string, before: string, mine: string, wardrobe: Wardrobe) {
    const { revisions } = await json<{ revisions: { id: string }[] }>(
      `${API}/${id}/revisions?pageSize=1000&fields=revisions(id)`,
    );
    const from = revisions.findIndex((revision) => revision.id === before);
    const to = revisions.findIndex((revision) => revision.id === mine);
    if (from < 0 || to - from <= 1) return;
    let all = wardrobe;
    for (const revision of revisions.slice(from + 1, to)) {
      all = merge(all, readWardrobe(await contents(`${id}/revisions/${revision.id}`)));
    }
    await save(id, all, 'id');
  }

  return {
    async read() {
      const file = await wardrobeFile();
      if (!file) return null;
      const revision = await stamp(file.id);
      const saved = readWardrobe(await contents(file.id));
      return { wardrobe: merge(saved, emptyWardrobe()), revision };
    },
    async write(wardrobe, revision) {
      const file = await wardrobeFile();
      if (!file) {
        if (revision !== null) return false;
        await create(WARDROBE, new Blob([JSON.stringify(wardrobe)], { type: 'application/json' }));
        return true;
      }
      if ((await stamp(file.id)) !== revision) return false;
      const saved = await save(file.id, wardrobe, 'headRevisionId');
      if (revision && saved.headRevisionId) await rescue(file.id, revision, saved.headRevisionId, wardrobe);
      return true;
    },
    async photos() {
      const found: PhotoFiles = new Map();
      for (const file of await list()) {
        const [, piece, kind] = PHOTO_NAME.exec(file.name ?? '') ?? [];
        if (piece) found.set(piece, { [kind as PhotoKind]: file.id, ...found.get(piece) });
      }
      return found;
    },
    upload: async (id, kind, data) => void (await create(`photo_${id}_${kind}`, data)),
    download: async (fileId) => (await call(`${API}/${fileId}?alt=media`)).blob(),
    remove: async (fileId) => void (await call(`${API}/${fileId}`, { method: 'DELETE' })),
    async removeAll() {
      const files = await list();
      // The wardrobe goes last, so stopping halfway leaves something that can be deleted again.
      files.sort((a, b) => Number(a.name === WARDROBE) - Number(b.name === WARDROBE));
      for (const file of files) await this.remove(file.id);
    },
  };
}
