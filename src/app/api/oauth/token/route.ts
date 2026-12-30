import { googleConfig } from '@/lib/server/google';
import { exchange } from '@/lib/server/oauth';

const headers = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };

export async function POST(req: Request) {
  if (!googleConfig()) return Response.json({ error: 'temporarily_unavailable' }, { status: 503, headers });
  const result = await exchange(req, new URLSearchParams(await req.text()));
  if (typeof result !== 'string') return Response.json(result, { headers });
  return Response.json({ error: result }, { status: result === 'temporarily_unavailable' ? 503 : 400, headers });
}
