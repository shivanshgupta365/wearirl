import NextAuth from 'next-auth';
import { adminAuthConfigured, authOptions } from '@/lib/auth';

const handler = NextAuth(authOptions);

async function securedHandler(request: Request, context: unknown) {
  if (!adminAuthConfigured()) {
    return Response.json({ error: 'Admin authentication is not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
  return handler(request, context);
}

export { securedHandler as GET, securedHandler as POST };
