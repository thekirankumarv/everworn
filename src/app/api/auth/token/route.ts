import {
  accessToken,
  cookie,
  googleConfig,
  publicProfile,
  readCookie,
  SESSION_COOKIE,
  YEAR,
  type GoogleSession,
} from '@/lib/server/google';
import { seal, unseal } from '@/lib/server/seal';

const headers = { 'Cache-Control': 'no-store' };
const WEEK = 7 * 86_400_000;

const renewed = async (session: GoogleSession) => ({
  ...headers,
  'Set-Cookie': cookie(SESSION_COOKIE, await seal('session', { ...session, at: Date.now() }, YEAR), YEAR),
});

export async function POST(req: Request) {
  if (!googleConfig()) return Response.json({ error: 'unavailable' }, { status: 501, headers });
  const session = await unseal<GoogleSession>('session', readCookie(req, SESSION_COOKIE));
  if (!session?.refreshToken) return Response.json({ error: 'signed-out' }, { status: 401, headers });
  const token = await accessToken(session.refreshToken);
  if (token === 'revoked') {
    const kept = await renewed({ ...session, refreshToken: '' });
    return Response.json({ error: 'signed-out' }, { status: 401, headers: kept });
  }
  if (!token) return Response.json({ error: 'google' }, { status: 502, headers });
  // Using the app renews the year, so a sign-in in use never runs out.
  const dueForRenewal = Date.now() - (session.at ?? 0) > WEEK;
  return Response.json(
    { ...token, ...publicProfile(session) },
    { headers: dueForRenewal ? await renewed(session) : headers },
  );
}
