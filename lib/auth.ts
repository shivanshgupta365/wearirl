import 'server-only';

import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';

export const authOptions: NextAuthOptions = {
  providers: [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID || 'not-configured', clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'not-configured' })],
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
  pages: { signIn: '/admin/sign-in' },
  callbacks: {
    async signIn({ user, account, profile }) {
      const allowlist = adminAllowlist();
      const verified = profile && typeof profile === 'object' && 'email_verified' in profile && profile.email_verified === true;
      return Boolean(account?.provider === 'google' && verified && user.email && allowlist.has(normalizeEmail(user.email)));
    },
  },
};

function normalizeEmail(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase();
}

export function adminAllowlist(): Set<string> {
  return new Set((process.env.ADMIN_EMAIL_ALLOWLIST || '')
    .split(',')
    .map(normalizeEmail)
    .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)));
}

export function adminAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && (process.env.NEXTAUTH_SECRET?.length ?? 0) >= 32 && adminAllowlist().size);
}

export async function requireAdmin(): Promise<{ allowed: boolean; configured: boolean; email?: string }> {
  const configured = adminAuthConfigured();
  if (!configured && process.env.NODE_ENV === 'development' && process.env.ADMIN_DEV_BYPASS === 'true') return { allowed: true, configured: false, email: 'local-development' };
  if (!configured) return { allowed: false, configured: false };
  const session = await getServerSession(authOptions);
  const email = session?.user?.email ? normalizeEmail(session.user.email) : undefined;
  return { allowed: Boolean(email && adminAllowlist().has(email)), configured: true, email };
}
