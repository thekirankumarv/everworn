import { cookie, googleConfig, readCookie, toGoogle } from '@/lib/server/google';
import { readRequest, type ConnectRequest } from '@/lib/server/oauth';
import { nonce, seal, unseal } from '@/lib/server/seal';

const COOKIE = 'ew_consent';
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const page = (body: string, status = 200, setCookie?: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Connect to Everworn</title><style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#e9edf3;color:#17162b;font:1rem/1.5 system-ui,sans-serif}
main{width:min(26rem,100% - 2rem);box-sizing:border-box;padding:2rem;border-radius:1.6rem;background:#f8fafc}
h1{margin:0 0 1rem;font-size:1.8rem;line-height:1.1;letter-spacing:-.02em;text-wrap:balance}ul{padding-left:1.2rem;margin:0 0 1rem}p{margin:0 0 1rem;color:#5a5b74}
button{min-height:3rem;padding:0 1.5rem;border:0;border-radius:99px;background:#17162b;color:#f8fafc;font:600 1rem system-ui;cursor:pointer}button+button{background:none;color:#17162b}
</style></head><body><main>${body}</main></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com https://claude.ai https://claude.com https://chatgpt.com http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'",
        'Referrer-Policy': 'same-origin',
        ...(setCookie && { 'Set-Cookie': setCookie }),
      },
    },
  );

const stop = (message: string) => page(`<h1>Everworn can’t connect</h1><p>${escape(message)}</p>`, 400);
const notSetUp = () => stop('Google Drive isn’t set up on this copy of Everworn yet.');

export async function GET(req: Request) {
  if (!googleConfig()) return notSetUp();
  const request = await readRequest(req);
  if (typeof request === 'string') return stop(request);
  const once = nonce();
  const sealed = await seal('consent', { ...request, once }, 600);
  return page(
    `<h1>Let ${escape(request.name)} use your wardrobe?</h1><ul><li>See your pieces, their photos, looks and trips</li><li>Edit details, save looks and plans, and move pieces to the bin</li></ul>
<p>It can’t delete anything for good or see other files in your Drive. The connection goes to <strong>${escape(new URL(request.redirect).host)}</strong>. Next, Google asks you to sign in.</p>
<form method="post"><input type="hidden" name="request" value="${sealed}"><button name="answer" value="yes">Allow</button><button name="answer" value="no">Cancel</button></form>`,
    200,
    cookie(COOKIE, once, 600, '/api/oauth', 'Strict'),
  );
}

export async function POST(req: Request) {
  if (!googleConfig()) return notSetUp();
  const form = new URLSearchParams(await req.text());
  const request = await unseal<ConnectRequest & { once: string }>('consent', form.get('request'));
  // The cookie proves this browser saw the page, so another site can't approve on someone's behalf.
  const sameBrowser = request?.once === readCookie(req, COOKIE);
  const sameSite = req.headers.get('origin') === new URL(req.url).origin;
  if (!request || !sameBrowser || !sameSite) return stop('This page expired. Start again from your AI app.');
  if (form.get('answer') !== 'yes') {
    const to = new URL(request.redirect);
    to.searchParams.set('error', 'access_denied');
    if (request.state) to.searchParams.set('state', request.state);
    return new Response(null, { status: 303, headers: { Location: to.toString() } });
  }
  return toGoogle(req, { approved: await seal('approved', request, 600) });
}
