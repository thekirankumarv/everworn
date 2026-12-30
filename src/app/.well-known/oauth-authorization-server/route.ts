import { issuer, SCOPE } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) => {
  const at = issuer(req);
  return Response.json(
    {
      issuer: at,
      authorization_endpoint: `${at}/api/oauth/authorize`,
      token_endpoint: `${at}/api/oauth/token`,
      registration_endpoint: `${at}/api/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      authorization_response_iss_parameter_supported: true,
      scopes_supported: [SCOPE],
    },
    { headers: { 'Access-Control-Allow-Origin': '*' } },
  );
};
