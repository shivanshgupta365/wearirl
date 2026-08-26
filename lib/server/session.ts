import 'server-only';

import { createHmac, randomBytes } from 'node:crypto';
import { sessionHmacSecret } from '@/lib/server/config';

export const SESSION_COOKIE = 'wearirl_session';
const THIRTY_DAYS = 60 * 60 * 24 * 30;

function cookieValue(request: Request, name: string): string | null {
  const cookie = request.headers.get('cookie') || '';
  for (const part of cookie.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(value.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export interface SessionContext {
  id: string;
  hash: string;
  setCookie?: string;
}

export function sessionContext(request: Request): SessionContext {
  const current = cookieValue(request, SESSION_COOKIE);
  const id = current && /^[a-zA-Z0-9_-]{20,80}$/.test(current)
    ? current
    : randomBytes(24).toString('base64url');
  const secret = sessionHmacSecret();
  const hash = createHmac('sha256', secret).update(id).digest('hex');
  return {
    id,
    hash,
    setCookie: current
      ? undefined
      : `${SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=${THIRTY_DAYS}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`,
  };
}

export function withSessionCookie(response: Response, session: SessionContext): Response {
  if (session.setCookie) response.headers.append('set-cookie', session.setCookie);
  return response;
}
