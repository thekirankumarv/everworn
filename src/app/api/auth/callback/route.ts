import { cookie, exchangeCode, googleConfig, readCookie, safeReturn, SESSION_COOKIE, STATE_COOKIE, YEAR } from '@/lib/server/google';
import { finishConnection } from '@/lib/server/oauth';
import { seal } from '@/lib/server/seal';

export async function GET(req: Request) {
  const url = new URL(req.url);
  let saved: { state?: string; back?: string; approved?: string } = {};
  try {
    saved = JSON.parse(readCookie(req, STATE_COOKIE) ?? '{}');
  } catch {}
  const go = (to: URL | string, session?: string) => {
    const headers = new Headers({ Location: to.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    headers.append('Set-Cookie', cookie(STATE_COOKIE, '', 0));
    if (session) headers.append('Set-Cookie', cookie(SESSION_COOKIE, session, YEAR));
    return new Response(null, { status: 303, headers });
  };
  const back = (result: string, session?: string) => {
    const to = new URL(safeReturn(saved.back), url);
    to.searchParams.set('drive', result);
    return go(to, session);
  };

  const mine = !!saved.state && url.searchParams.get('state') === saved.state;
  if (!googleConfig() || !mine) return back('failed');
  const code = url.searchParams.get('code');
  const who = code ? await exchangeCode(req, code).catch(() => null) : null;
  if (saved.approved) return go((await finishConnection(req, saved.approved, who && who !== 'scope' ? who : null)) ?? new URL('/', url));
  if (!code) return back('cancelled');
  if (!who) return back('failed');
  if (who === 'scope') return back('scope');
  return back('ok', await seal('session', { ...who, at: Date.now() }, YEAR));
}
