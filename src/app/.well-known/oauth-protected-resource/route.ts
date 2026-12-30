import { issuer, resource, SCOPE } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) =>
  Response.json(
    {
      resource: resource(req),
      authorization_servers: [issuer(req)],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ['header'],
      resource_name: 'Everworn',
    },
    { headers: { 'Access-Control-Allow-Origin': '*' } },
  );
