import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminAllowlist, adminAuthConfigured, authOptions, requireAdmin } from '@/lib/auth';
import { GET as health } from '@/app/api/health/route';
import { GET as authRoute } from '@/app/api/auth/[...nextauth]/route';

describe('admin allowlist and health behavior', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('normalizes valid allowlist entries and rejects malformed entries', () => {
    vi.stubEnv('ADMIN_EMAIL_ALLOWLIST', ' Admin@Example.com,not-an-email, second@example.org ');
    expect([...adminAllowlist()]).toEqual(['admin@example.com', 'second@example.org']);
  });

  it('requires verified Google identity and a complete auth configuration', async () => {
    vi.stubEnv('ADMIN_EMAIL_ALLOWLIST', 'admin@example.com');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'client');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    vi.stubEnv('NEXTAUTH_SECRET', 'n'.repeat(32));
    expect(adminAuthConfigured()).toBe(true);
    const signIn = authOptions.callbacks?.signIn;
    expect(signIn).toBeTypeOf('function');
    expect(await signIn?.({ user: { id: '1', email: 'admin@example.com' }, account: { provider: 'google' }, profile: { email_verified: false } } as never)).toBe(false);
    expect(await signIn?.({ user: { id: '1', email: 'ADMIN@example.com' }, account: { provider: 'google' }, profile: { email_verified: true } } as never)).toBe(true);
  });

  it('makes local admin bypass explicit instead of automatic', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('NEXTAUTH_SECRET', '');
    vi.stubEnv('ADMIN_EMAIL_ALLOWLIST', '');
    vi.stubEnv('ADMIN_DEV_BYPASS', '');
    expect(await requireAdmin()).toMatchObject({ allowed: false, configured: false });
    vi.stubEnv('ADMIN_DEV_BYPASS', 'true');
    expect(await requireAdmin()).toMatchObject({ allowed: true, configured: false, email: 'local-development' });
  });

  it('keeps the auth endpoint closed when OAuth secrets are absent', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('NEXTAUTH_SECRET', '');
    vi.stubEnv('ADMIN_EMAIL_ALLOWLIST', '');
    const response = await authRoute(new Request('http://localhost/api/auth/providers'), { params: Promise.resolve({ nextauth: ['providers'] }) });
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns a secret-free degraded health response and fails production-critical config', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('SESSION_HMAC_SECRET', 'super-secret-value-that-must-never-appear-in-health');
    let response = await health();
    let text = await response.text();
    expect(response.status).toBe(200);
    expect(text).not.toContain('super-secret-value');

    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SESSION_HMAC_SECRET', '');
    vi.stubEnv('NEXT_PUBLIC_APP_ORIGIN', '');
    response = await health();
    text = await response.text();
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ status: 'error', checks: { sessionHmac: { ok: false }, canonicalOrigin: { ok: false } } });
  });
});
