const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Each purpose has its own key, so a value sealed for one use is never accepted for another. */
type Purpose = 'session' | 'client' | 'consent' | 'approved' | 'code' | 'access' | 'refresh';

async function deriveKey(purpose: Purpose) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  const base = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('everworn'), info: encoder.encode(purpose) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Encrypts a value so it can be handed to a browser or client instead of being kept in a database. */
export async function seal(purpose: Purpose, data: object, seconds: number) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = encoder.encode(JSON.stringify({ data, exp: Math.floor(Date.now() / 1000) + seconds }));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(purpose), body);
  return Buffer.concat([iv, new Uint8Array(encrypted)]).toString('base64url');
}

/** Null when the value was altered, has expired or was sealed for something else. */
export async function unseal<T>(purpose: Purpose, value: string | null | undefined): Promise<T | null> {
  if (!value) return null;
  const key = await deriveKey(purpose);
  try {
    const raw = Buffer.from(value, 'base64url');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, key, raw.subarray(12));
    const { data, exp } = JSON.parse(decoder.decode(plain)) as { data: T; exp: number };
    return exp > Date.now() / 1000 ? data : null;
  } catch {
    return null;
  }
}

export const nonce = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
