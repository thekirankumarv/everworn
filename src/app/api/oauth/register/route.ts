import { googleConfig } from '@/lib/server/google';
import { register } from '@/lib/server/oauth';

const headers = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };

export async function POST(req: Request) {
  if (!googleConfig()) return Response.json({ error: 'temporarily_unavailable' }, { status: 503, headers });
  const client = await register(await req.json().catch(() => null));
  if (client) return Response.json(client, { status: 201, headers });
  return Response.json(
    {
      error: 'invalid_redirect_uri',
      error_description: 'Everworn connects to Claude, ChatGPT and apps on your own computer.',
    },
    { status: 400, headers },
  );
}
