import 'server-only';

import { randomBytes } from 'node:crypto';

const globalSecrets = globalThis as unknown as { wearirlDevelopmentHmacSecret?: string };

export class ServerConfigurationError extends Error {
  readonly code = 'SERVER_CONFIGURATION_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'ServerConfigurationError';
  }
}

export function sessionHmacSecret(): string {
  const configured = process.env.SESSION_HMAC_SECRET?.trim();
  if (configured && (process.env.NODE_ENV !== 'production' || configured.length >= 32)) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new ServerConfigurationError('SESSION_HMAC_SECRET must be configured with at least 32 characters.');
  }
  globalSecrets.wearirlDevelopmentHmacSecret ??= randomBytes(32).toString('base64url');
  return globalSecrets.wearirlDevelopmentHmacSecret;
}

export function canonicalAppOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_ORIGIN?.trim();
  if (!configured) {
    if (process.env.NODE_ENV === 'production') {
      throw new ServerConfigurationError('NEXT_PUBLIC_APP_ORIGIN must be configured in production.');
    }
    return new URL(request.url).origin;
  }

  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new ServerConfigurationError('NEXT_PUBLIC_APP_ORIGIN must be a valid HTTP(S) origin.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.origin === 'null') {
    throw new ServerConfigurationError('NEXT_PUBLIC_APP_ORIGIN must be a valid HTTP(S) origin.');
  }
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    throw new ServerConfigurationError('NEXT_PUBLIC_APP_ORIGIN must use HTTPS in production.');
  }
  return url.origin;
}
