import Link from 'next/link';
import { adminAuthConfigured } from '@/lib/auth';

export default function AdminSignInPage() {
  const configured = adminAuthConfigured();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink px-6 text-white">
      <div className="w-full max-w-md border-t border-white/25 pt-6">
        <p className="text-xs tracking-[0.2em] text-white/55 uppercase">wearIRL internal</p>
        <h1 className="mt-4 text-4xl font-medium tracking-tight">Intent has a pulse.</h1>
        <p className="mt-4 text-sm leading-6 text-white/60">The admin surface is invite-only. Sign in with an allowlisted Google account.</p>
        {configured ? <Link href="/api/auth/signin/google?callbackUrl=/admin" className="mt-8 block bg-white px-5 py-3 text-center text-sm font-medium text-ink">Continue with Google</Link> : <div className="mt-8 border border-amber-300/30 bg-amber-300/10 p-4 text-sm text-amber-100">Google OAuth is not configured. Add the auth variables from <code>.env.example</code>.</div>}
        <Link href="/" className="mt-5 inline-block text-sm text-white/50 hover:text-white">← Consumer site</Link>
      </div>
    </main>
  );
}
