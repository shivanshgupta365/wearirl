import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const network = vi.hoisted(() => ({ mode: 'success' as 'success' | 'redirect', calls: 0, pinned: [] as string[] }));

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]),
}));

vi.mock('node:http', () => ({
  request: (options: { hostname: string; lookup: (hostname: string, options: object, callback: (error: Error | null, address: string, family: number) => void) => void }, callback: (response: Readable & { statusCode?: number; headers?: Record<string, string> }) => void) => {
    network.calls += 1;
    const request = new EventEmitter() as EventEmitter & {
      setTimeout: (milliseconds: number, handler: () => void) => typeof request;
      destroy: (error?: Error) => typeof request;
      end: () => void;
    };
    request.setTimeout = () => request;
    request.destroy = (error) => {
      if (error) queueMicrotask(() => request.emit('error', error));
      return request;
    };
    request.end = () => {
      options.lookup(options.hostname, {}, (error, address) => {
        if (error) request.emit('error', error);
        else network.pinned.push(address);
      });
      queueMicrotask(() => {
        const response = Readable.from(network.mode === 'success' ? [Buffer.from('png-bytes')] : []) as Readable & { statusCode?: number; headers?: Record<string, string> };
        response.statusCode = network.mode === 'success' ? 200 : 302;
        response.headers = network.mode === 'success'
          ? { 'content-type': 'image/png', 'content-length': '9' }
          : { location: `http://example.com/hop-${network.calls}` };
        callback(response);
      });
    };
    return request;
  },
}));

vi.mock('node:https', () => ({ request: vi.fn(() => { throw new Error('HTTPS was not expected in this fixture'); }) }));

import { fetchPublicResource } from '@/lib/server/remote-fetch';

describe('pinned public resource fetches', () => {
  beforeEach(() => {
    network.mode = 'success';
    network.calls = 0;
    network.pinned = [];
  });

  it('connects through the exact address that passed DNS validation', async () => {
    const result = await fetchPublicResource('http://example.com/product.png', { allowedTypes: /^image\/png$/, maxBytes: 100, timeoutMs: 2_000 });
    expect(new TextDecoder().decode(result.bytes)).toBe('png-bytes');
    expect(network.pinned).toEqual(['93.184.216.34']);
    expect(network.calls).toBe(1);
  });

  it('stops after three redirects instead of following an unbounded chain', async () => {
    network.mode = 'redirect';
    await expect(fetchPublicResource('http://example.com/start', { maxBytes: 100, timeoutMs: 2_000 })).rejects.toThrow('Too many redirects');
    expect(network.calls).toBe(4);
    expect(network.pinned).toHaveLength(4);
  });
});
