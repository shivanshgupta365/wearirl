'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionQuality, RealTimeClient } from '@decartai/sdk';
import type { CatalogItem } from '@/lib/look/types';
import type { MotionTryOnItem } from '@/lib/tryon/contracts';

export type MotionPhase = 'idle' | 'authorizing' | 'connecting' | 'queued' | 'mapping' | 'live' | 'unavailable' | 'error';

export interface MotionMirrorState {
  phase: MotionPhase;
  remoteStream: MediaStream | null;
  error: string | null;
  quality: ConnectionQuality | null;
  itemKey: string;
}

function toInstructionItem(item: CatalogItem): MotionTryOnItem {
  return {
    itemId: item.itemId,
    title: item.title,
    category: item.category as MotionTryOnItem['category'],
    subtype: item.analysis?.subtype,
    dominantColor: item.analysis?.dominant_color,
    brand: item.source?.brand,
  };
}

async function loadBitmap(assetUrl: string): Promise<ImageBitmap> {
  const response = await fetch(assetUrl, { cache: 'force-cache', credentials: 'omit' });
  if (!response.ok) throw new Error('A selected product image could not be loaded.');
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) throw new Error('A selected product reference was not an image.');
  const blob = await response.blob();
  return createImageBitmap(blob);
}

async function buildReferenceBoard(items: CatalogItem[]): Promise<Blob> {
  const withAssets = items.filter((item): item is CatalogItem & { assetUrl: string } => Boolean(item.assetUrl)).slice(0, 4);
  if (!withAssets.length) throw new Error('Choose a product with a usable image.');
  const loaded = await Promise.allSettled(withAssets.map((item) => loadBitmap(item.assetUrl)));
  const bitmaps = loaded.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
  if (!bitmaps.length) throw new Error('The selected product references could not be prepared.');

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('This browser cannot prepare a try-on reference.');
  context.fillStyle = '#f7f5f0';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const columns = bitmaps.length === 1 ? 1 : 2;
  const rows = Math.ceil(bitmaps.length / columns);
  const cellWidth = canvas.width / columns;
  const cellHeight = canvas.height / rows;
  bitmaps.forEach((bitmap, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const padding = bitmaps.length === 1 ? 92 : 54;
    const maxWidth = cellWidth - padding * 2;
    const maxHeight = cellHeight - padding * 2;
    const scale = Math.min(maxWidth / bitmap.width, maxHeight / bitmap.height);
    const width = bitmap.width * scale;
    const height = bitmap.height * scale;
    context.drawImage(bitmap, column * cellWidth + (cellWidth - width) / 2, row * cellHeight + (cellHeight - height) / 2, width, height);
    bitmap.close();
  });
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Reference encoding failed.')), 'image/jpeg', 0.94));
}

async function motionInstruction(items: CatalogItem[], signal: AbortSignal): Promise<string> {
  const response = await fetch('/api/tryon/instruction', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items: items.map(toInstructionItem) }),
    signal,
  });
  const result = await response.json() as { instruction?: string };
  if (!response.ok || !result.instruction) throw new Error('Claude could not map this look.');
  return result.instruction;
}

export function useDecartMotionMirror(input: { stream: MediaStream | null; enabled: boolean; items: CatalogItem[] }): MotionMirrorState {
  const itemKey = useMemo(() => input.items.map((item) => `${item.itemId}:${item.assetSha256 || item.assetUrl || ''}`).join('|'), [input.items]);
  const itemsRef = useRef(input.items);
  const clientRef = useRef<RealTimeClient | null>(null);
  const updateRevisionRef = useRef(0);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [state, setState] = useState<Omit<MotionMirrorState, 'itemKey'>>({ phase: 'idle', remoteStream: null, error: null, quality: null });
  const shouldConnect = input.enabled && Boolean(input.stream) && input.items.length > 0;
  useEffect(() => { itemsRef.current = input.items; }, [input.items]);

  useEffect(() => {
    if (!shouldConnect || !input.stream) {
      clientRef.current?.disconnect();
      clientRef.current = null;
      const idleTimer = window.setTimeout(() => setState({ phase: 'idle', remoteStream: null, error: null, quality: null }), 0);
      return () => window.clearTimeout(idleTimer);
    }
    let cancelled = false;
    let realtime: RealTimeClient | null = null;
    const authorizingTimer = window.setTimeout(() => setState((current) => ({ ...current, phase: 'authorizing', error: null })), 0);

    void (async () => {
      try {
        const tokenResponse = await fetch('/api/tryon/token', { method: 'POST' });
        const token = await tokenResponse.json() as { apiKey?: string; model?: string; code?: string; error?: string };
        if (!tokenResponse.ok || !token.apiKey) {
          const unavailable = token.code === 'DECART_NOT_CONFIGURED';
          throw Object.assign(new Error(token.error || 'Natural motion is unavailable.'), { unavailable });
        }
        if (cancelled) return;
        setState((current) => ({ ...current, phase: 'connecting' }));
        const { createDecartClient, models } = await import('@decartai/sdk');
        const client = createDecartClient({ apiKey: token.apiKey, telemetry: false });
        const connectivity = await client.realtime.checkConnectivity();
        if (connectivity.quality === 'critical') throw new Error('This network cannot sustain natural-motion video right now.');
        if (cancelled) return;
        realtime = await client.realtime.connect(input.stream, {
          model: models.realtime('lucy-vton-latest'),
          mirror: true,
          resolution: '720p',
          debugQuality: true,
          initialState: { passthrough: true },
          onRemoteStream: (remoteStream) => {
            if (!cancelled) setState((current) => ({ ...current, remoteStream }));
          },
          onConnectionChange: (connection) => {
            if (cancelled) return;
            if (connection === 'generating') setState((current) => ({ ...current, phase: 'live', error: null }));
            else if (connection === 'connecting' || connection === 'reconnecting') setState((current) => ({ ...current, phase: 'connecting' }));
            else if (connection === 'disconnected') setState((current) => ({ ...current, phase: 'error', error: 'The natural-motion session disconnected.' }));
          },
          onConnectionQuality: (report) => {
            if (!cancelled) setState((current) => ({ ...current, quality: report.quality }));
          },
          onQueuePosition: ({ position }) => {
            if (!cancelled && position > 0) setState((current) => ({ ...current, phase: 'queued' }));
          },
        });
        if (cancelled) { realtime.disconnect(); return; }
        clientRef.current = realtime;
        setSessionRevision((value) => value + 1);
      } catch (error) {
        if (cancelled) return;
        const unavailable = typeof error === 'object' && error !== null && 'unavailable' in error;
        setState({ phase: unavailable ? 'unavailable' : 'error', remoteStream: null, error: error instanceof Error ? error.message : 'Natural motion is unavailable.', quality: null });
      }
    })();

    return () => {
      window.clearTimeout(authorizingTimer);
      cancelled = true;
      updateRevisionRef.current += 1;
      realtime?.disconnect();
      if (clientRef.current === realtime) clientRef.current = null;
    };
  }, [input.stream, shouldConnect]);

  useEffect(() => {
    const client = clientRef.current;
    if (!client || !itemKey || !sessionRevision) return;
    const revision = ++updateRevisionRef.current;
    const controller = new AbortController();
    setState((current) => ({ ...current, phase: 'mapping', error: null }));
    void Promise.all([buildReferenceBoard(itemsRef.current), motionInstruction(itemsRef.current, controller.signal)])
      .then(async ([reference, instruction]) => {
        if (revision !== updateRevisionRef.current) return;
        await client.setImage(reference, { prompt: instruction, enhance: false, timeout: 30_000 });
      })
      .catch((error) => {
        if (revision !== updateRevisionRef.current || controller.signal.aborted) return;
        setState((current) => ({ ...current, phase: 'error', error: error instanceof Error ? error.message : 'This look could not be mapped.' }));
      });
    return () => { controller.abort(); };
  }, [itemKey, sessionRevision]);

  return { ...state, itemKey };
}
