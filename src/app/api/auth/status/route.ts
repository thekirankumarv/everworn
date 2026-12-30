import { googleConfig, publicProfile, readCookie, SESSION_COOKIE, type GoogleSession } from '@/lib/server/google';
import { unseal } from '@/lib/server/seal';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const available = !!googleConfig();
  const session = available ? await unseal<GoogleSession>('session', readCookie(req, SESSION_COOKIE)) : null;
  return Response.json(
    { available, ...(session && { known: publicProfile(session) }) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
