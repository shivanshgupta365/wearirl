import 'server-only';

import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const MAX_REDIRECTS = 3;
const MAX_URL_LENGTH = 4_096;

const nonPublicIpv4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) nonPublicIpv4.addSubnet(network, prefix, 'ipv4');

const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');
const nonPublicIpv6 = new BlockList();
for (const [network, prefix] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const) nonPublicIpv6.addSubnet(network, prefix, 'ipv6');

export class RemoteResourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RemoteResourceError';
  }
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !nonPublicIpv4.check(address, 'ipv4');
  if (family === 6) return globalIpv6.check(address, 'ipv6') && !nonPublicIpv6.check(address, 'ipv6');
  return false;
}

function remainingMs(deadline: number): number {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new RemoteResourceError('Remote request timed out');
  return remaining;
}

async function withDeadline<T>(promise: Promise<T>, deadline: number): Promise<T> {
  const remaining = remainingMs(deadline);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RemoteResourceError('Remote request timed out')), remaining);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parsePublicUrl(rawUrl: string): URL {
  if (!rawUrl || rawUrl.length > MAX_URL_LENGTH) throw new RemoteResourceError('Remote URL is invalid');
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new RemoteResourceError('Remote URL is invalid');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new RemoteResourceError('Only HTTP(S) URLs are supported');
  if (url.username || url.password) throw new RemoteResourceError('Credentialed URLs are not supported');
  if (url.port && !['80', '443'].includes(url.port)) throw new RemoteResourceError('Non-standard ports are not supported');
  return url;
}

async function resolvePublicUrl(rawUrl: string, deadline: number): Promise<{ url: URL; addresses: LookupAddress[] }> {
  const url = parsePublicUrl(rawUrl);
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw new RemoteResourceError('Private hosts are not supported');
  }

  const directFamily = isIP(hostname);
  const addresses = directFamily
    ? [{ address: hostname, family: directFamily }]
    : await withDeadline(lookup(hostname, { all: true, verbatim: true }), deadline);
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new RemoteResourceError('Host does not resolve exclusively to public addresses');
  }
  return { url, addresses };
}

export async function assertPublicUrl(rawUrl: string, timeoutMs = 3_000): Promise<URL> {
  return (await resolvePublicUrl(rawUrl, Date.now() + timeoutMs)).url;
}

function pinnedLookup(addresses: LookupAddress[]): LookupFunction {
  return ((_hostname, options, callback) => {
    const requestedFamily = typeof options === 'number' ? options : options?.family;
    const selected = addresses.find((entry) => !requestedFamily || entry.family === requestedFamily) ?? addresses[0];
    if (!selected) {
      const error = Object.assign(new Error('No validated address is available'), { code: 'ENOTFOUND' });
      callback(error, '', 0);
      return;
    }
    callback(null, selected.address, selected.family);
  }) as LookupFunction;
}

function requestOnce(resolved: { url: URL; addresses: LookupAddress[] }, deadline: number): Promise<{ status: number; headers: IncomingHttpHeaders; body: IncomingMessage }> {
  const { url, addresses } = resolved;
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const options: RequestOptions = {
    protocol: url.protocol,
    hostname,
    port: url.port || undefined,
    path: `${url.pathname}${url.search}`,
    method: 'GET',
    headers: {
      accept: 'image/avif,image/webp,image/png,image/jpeg',
      host: url.host,
      'user-agent': 'WearIRL-Product-Importer/1.0',
    },
    lookup: pinnedLookup(addresses),
  };

  return new Promise((resolve, reject) => {
    const timeoutMs = remainingMs(deadline);
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(options, (response) => {
      const clearDeadline = () => clearTimeout(deadlineTimer);
      response.once('end', clearDeadline);
      response.once('close', clearDeadline);
      resolve({ status: response.statusCode ?? 0, headers: response.headers, body: response });
    });
    const deadlineTimer = setTimeout(() => request.destroy(new RemoteResourceError('Remote request timed out')), timeoutMs);
    request.setTimeout(timeoutMs, () => request.destroy(new RemoteResourceError('Remote request timed out')));
    request.once('error', (error) => {
      clearTimeout(deadlineTimer);
      reject(error);
    });
    request.end();
  });
}

function headerValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

async function readLimited(response: IncomingMessage, maxBytes: number): Promise<Uint8Array> {
  const rawLength = headerValue(response.headers['content-length']);
  if (/^\d+$/.test(rawLength) && Number(rawLength) > maxBytes) {
    response.destroy();
    throw new RemoteResourceError('Response is too large');
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    response.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > maxBytes) {
        response.destroy();
        fail(new RemoteResourceError('Response is too large'));
        return;
      }
      chunks.push(chunk);
    });
    response.once('end', () => {
      if (settled) return;
      settled = true;
      resolve(new Uint8Array(Buffer.concat(chunks, total)));
    });
    response.once('aborted', () => fail(new RemoteResourceError('Remote response was interrupted')));
    response.once('error', (error) => fail(error instanceof Error ? error : new RemoteResourceError('Remote response failed')));
  });
}

export async function fetchPublicResource(rawUrl: string, options: { maxBytes?: number; allowedTypes?: RegExp; timeoutMs?: number } = {}) {
  const maxBytes = options.maxBytes ?? 6_000_000;
  const timeoutMs = options.timeoutMs ?? 8_000;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new RemoteResourceError('Remote fetch limits are invalid');
  }

  const deadline = Date.now() + timeoutMs;
  let resolved = await resolvePublicUrl(rawUrl, deadline);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await requestOnce(resolved, deadline);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = headerValue(response.headers.location);
      response.body.resume();
      if (!location || redirects === MAX_REDIRECTS) throw new RemoteResourceError('Too many redirects');
      resolved = await resolvePublicUrl(new URL(location, resolved.url).toString(), deadline);
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      response.body.resume();
      throw new RemoteResourceError(`Remote server returned ${response.status}`);
    }

    const contentType = headerValue(response.headers['content-type']).split(';')[0].trim().toLowerCase();
    if (options.allowedTypes) {
      options.allowedTypes.lastIndex = 0;
      if (!options.allowedTypes.test(contentType)) {
        response.body.resume();
        throw new RemoteResourceError('Unexpected content type');
      }
    }
    return { bytes: await readLimited(response.body, maxBytes), contentType, finalUrl: resolved.url.toString() };
  }
  throw new RemoteResourceError('Unable to fetch resource');
}

export function normalizedHostname(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return url.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function domainMatches(pageUrl: string, claimedDomain: string): boolean {
  let page: URL;
  let claimed: URL;
  try {
    page = /^[a-z][a-z\d+.-]*:/i.test(pageUrl) ? new URL(pageUrl) : new URL(`https://${pageUrl}`);
    claimed = /^[a-z][a-z\d+.-]*:/i.test(claimedDomain) ? new URL(claimedDomain) : new URL(`https://${claimedDomain}`);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(page.protocol) || !['http:', 'https:'].includes(claimed.protocol)) return false;
  if (page.username || page.password || claimed.username || claimed.password || claimed.port || claimed.pathname !== '/' || claimed.search || claimed.hash) return false;
  const host = normalizedHostname(page.hostname);
  const expected = normalizedHostname(claimed.hostname);
  return Boolean(host && expected && host === expected);
}
