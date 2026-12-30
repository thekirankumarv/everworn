import {
  googleConfig,
  readCookie,
  safeReturn,
  SESSION_COOKIE,
  toGoogle,
  type GoogleSession,
} from '@/lib/server/google';
import { unseal } from '@/lib/server/seal';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const back = safeReturn(params.get('return'));
  if (!googleConfig()) return Response.redirect(new URL(back, req.url), 303);
  if (params.has('choose')) return toGoogle(req, { back }, { choose: true });
  const known = await unseal<GoogleSession>('session', readCookie(req, SESSION_COOKIE));
  return toGoogle(req, { back }, { hint: known?.email });
}
