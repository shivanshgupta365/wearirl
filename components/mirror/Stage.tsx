'use client';
/* eslint-disable @next/next/no-img-element -- arbitrary confirmed merchant assets cannot use a static Next image allowlist */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCamera } from '@/lib/mirror/useCamera';
import { useMirrorEngine, type EngineLayer } from '@/lib/mirror/useMirrorEngine';
import { isWebGL2Supported } from '@/lib/render/compositor';
import { interactionBus, type InteractionSource } from '@/lib/interaction/bus';
import { SLOT_IDS, SLOT_LABELS, type SlotId } from '@/lib/look/slots';
import { useLookStore } from '@/lib/look/store';
import { activeItemId, type CatalogItem } from '@/lib/look/types';
import { searchUrl } from '@/lib/search/connectors';
import type { MotionConsentMode } from '@/lib/tryon/contracts';
import { useDecartMotionMirror } from '@/lib/tryon/useDecartMotionMirror';
import type { AgentAction, AgentTurnResult } from '@/lib/contracts/agent';
import type { IntentChannel, IntentSignal, SupportedLocale } from '@/lib/contracts/intent';
import { ConsentGate } from './ConsentGate';
import { DebugOverlay } from './DebugOverlay';

type UiState = 'ready' | 'listening' | 'understanding' | 'executing' | 'degraded' | 'gesture';

const localeLabels: Record<SupportedLocale, string> = { 'en-IN': 'EN', 'hi-IN': 'हिं', 'kn-IN': 'ಕಂ' };

function channelFor(source: InteractionSource): IntentChannel {
  if (source === 'voice') return 'voice';
  if (source === 'gesture') return 'gesture';
  if (source === 'extension') return 'extension';
  return 'manual';
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
}

function videoFrameBlob(video: HTMLVideoElement): Promise<Blob | null> {
  if (!video.videoWidth || !video.videoHeight) return Promise.resolve(null);
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvasBlob(canvas);
}

export function Stage({ debug = false }: { debug?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const voiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [glUnsupported, setGlUnsupported] = useState(false);
  const [uiState, setUiState] = useState<UiState>('ready');
  const [notice, setNotice] = useState('Choose a slot, then stack products to try them on.');
  const [locale, setLocale] = useState<SupportedLocale>('en-IN');
  const [command, setCommand] = useState('');
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [recording, setRecording] = useState(false);
  const [swapBusy, setSwapBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [motionMode, setMotionMode] = useState<MotionConsentMode | null>(null);
  const look = useLookStore((state) => state.look);
  const items = useLookStore((state) => state.items);
  const hydrated = useLookStore((state) => state.hydrated);
  const camera = useCamera();
  const live = camera.status === 'granted' && Boolean(camera.stream);
  const focusedSlot = look.focusedSlot ?? 'eyes';
  const geometricOverlaysEnabled = process.env.NEXT_PUBLIC_ENABLE_GEOMETRIC_OVERLAYS === '1';

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !camera.stream) return;
    v.srcObject = camera.stream;
    void v.play().catch(() => undefined);
    return () => { v.srcObject = null; };
  }, [camera.stream]);

  const layers = useMemo(() => {
    const result: Partial<Record<SlotId, EngineLayer>> = {};
    for (const slot of SLOT_IDS) {
      const id = activeItemId(look, slot);
      const item = id ? items[id] : undefined;
      if (!id || !item?.assetUrl || item.importStatus && item.importStatus !== 'ready') continue;
      const fit = item.analysis?.fit;
      const overrides = look.overrides[id];
      result[slot] = {
        itemId: id,
        url: item.assetUrl,
        widthRatio: overrides?.width_ratio ?? fit?.width_ratio ?? 1,
        lengthRatio: overrides?.length_ratio ?? fit?.length_ratio ?? 1,
        offsetY: overrides?.offset_y ?? 0,
      };
    }
    return result;
  }, [look, items]);

  const motionItems = useMemo(() => look.layerOrder.flatMap((slot) => {
    const id = activeItemId(look, slot);
    const item = id ? items[id] : undefined;
    return item?.assetUrl && (!item.importStatus || item.importStatus === 'ready') ? [item] : [];
  }).slice(0, 4), [look, items]);

  const onGesture = useCallback((direction: 'next' | 'previous') => {
    const slot = useLookStore.getState().look.focusedSlot ?? 'eyes';
    interactionBus.dispatch({ type: 'mutate_look', mutation: { op: 'cycle_slot', slot, direction } }, 'gesture');
    setUiState('gesture');
    setNotice(direction === 'next' ? 'Swipe left · next item' : 'Swipe right · previous item');
    window.setTimeout(() => setUiState('ready'), 550);
  }, []);

  const stats = useMirrorEngine({
    video: videoRef,
    canvas: canvasRef,
    active: live,
    collectStats: debug,
    layers: geometricOverlaysEnabled && motionMode === 'private' ? layers : {},
    gestureEnabled,
    interactionBusy: recording || swapBusy || uiState === 'understanding' || uiState === 'executing',
    onGesture,
  });

  const motion = useDecartMotionMirror({
    stream: camera.stream,
    enabled: live && motionMode === 'natural',
    items: motionItems,
  });

  useEffect(() => {
    const output = remoteVideoRef.current;
    if (!output) return;
    output.srcObject = motion.remoteStream;
    if (motion.remoteStream) void output.play().catch(() => undefined);
    return () => { output.srcObject = null; };
  }, [motion.remoteStream]);

  useEffect(() => {
    if (motionMode !== 'natural') return;
    const message = motion.phase === 'authorizing' ? 'Authorizing a private natural-motion session…'
      : motion.phase === 'connecting' ? 'Connecting the natural-motion mirror…'
        : motion.phase === 'queued' ? 'The motion model is warming up…'
          : motion.phase === 'mapping' ? 'Claude mapped the selected products. Applying the look in motion…'
            : motion.phase === 'live' ? 'Natural try-on is live. Move, turn, and switch items without restarting the camera.'
              : motion.phase === 'unavailable' ? 'Add DECART_API_KEY for natural motion. Low-quality sticker overlays are disabled.'
                : motion.phase === 'error' && motion.error ? motion.error : null;
    if (!message) return;
    const timer = window.setTimeout(() => setNotice(message), 0);
    return () => window.clearTimeout(timer);
  }, [motion.error, motion.phase, motionMode]);

  const recordSignals = useCallback(async (signals: IntentSignal[], source: InteractionSource, activeLocale = locale) => {
    if (!signals.length) return;
    await fetch('/api/intent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signals, channel: channelFor(source), language: activeLocale }) }).catch(() => undefined);
  }, [locale]);

  const captureLook = useCallback(async () => {
    const canvas = canvasRef.current;
    const remoteVideo = remoteVideoRef.current;
    if (!canvas && !remoteVideo) { setNotice('Open the camera before capturing a look.'); return null; }
    setUiState('executing');
    setNotice('Capturing the current look…');
    const image = motion.phase === 'live' && remoteVideo
      ? await videoFrameBlob(remoteVideo)
      : canvas
        ? await canvasBlob(canvas)
        : null;
    if (!image) { setUiState('degraded'); setNotice('This browser could not capture the mirror canvas.'); return null; }
    const state = useLookStore.getState();
    const itemIds = [...new Set(Object.values(state.look.slots).flatMap((stack) => stack?.itemIds ?? []))];
    const selectedItems = itemIds.map((id) => state.items[id]).filter((item): item is CatalogItem => Boolean(item));
    const form = new FormData();
    form.set('image', image, 'wearirl-look.webp');
    form.set('metadata', JSON.stringify({ state: state.look, items: selectedItems }));
    try {
      const response = await fetch('/api/capture', { method: 'POST', body: form });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || 'Capture failed');
      setShareUrl(result.url);
      setUiState('ready');
      setNotice('Public look link created. Copy it when you are ready to share.');
      return result.url;
    } catch {
      setUiState('degraded');
      setNotice('Capture is temporarily unavailable. The live mirror is still running.');
      return null;
    }
  }, [motion.phase]);

  const copyShareUrl = useCallback(async () => {
    if (!shareUrl) { setNotice('Tap “Capture & share” to explicitly create a public link.'); return; }
    try { await navigator.clipboard.writeText(shareUrl); setNotice('Share link copied.'); }
    catch { setNotice(shareUrl); }
  }, [shareUrl]);

  useEffect(() => interactionBus.subscribe((event) => {
    const { action, source } = event;
    if (action.type === 'mutate_look') {
      const before = useLookStore.getState();
      before.dispatch(action.mutation);
      setSwapBusy(true);
      window.setTimeout(() => setSwapBusy(false), 120);
      if (action.mutation.op === 'stack_item' || action.mutation.op === 'activate_item') {
        const item = before.items[action.mutation.itemId];
        if (item) void recordSignals([{ brand: item.source?.brand || item.source?.merchant || 'wearIRL demo', action: action.mutation.op === 'stack_item' ? 'stack' : 'try_on', confidence: item.source ? 1 : 0.7, productId: item.itemId, category: item.category, sourceDomain: item.source?.sourceDomain }], source);
      }
      return;
    }
    if (action.type === 'open_search') {
      window.open(searchUrl(action.target, action.query), '_blank', 'noopener,noreferrer');
      return;
    }
    if (action.type === 'open_mirror') { setNotice('You are already in the live motion mirror.'); return; }
    if (action.type === 'capture') { void captureLook(); return; }
    if (action.type === 'share') { void copyShareUrl(); return; }
    if (action.type === 'open_shop') {
      const item = useLookStore.getState().items[action.itemId];
      if (item?.source?.shopToken) window.open(`/api/shop?token=${encodeURIComponent(item.source.shopToken)}`, '_blank', 'noopener,noreferrer');
      else setNotice('This demo item has no merchant destination.');
      return;
    }
    if (action.type === 'no_op') setNotice(action.reason);
  }), [captureLook, copyShareUrl, recordSignals]);

  const runAgent = useCallback(async (utterance: string, source: 'text' | 'voice') => {
    const clean = utterance.trim();
    if (!clean) return;
    setUiState('understanding');
    setNotice(source === 'voice' ? 'Understanding your voice command…' : 'Understanding your command…');
    const state = useLookStore.getState();
    try {
      const response = await fetch('/api/agent/turn', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source, locale, utterance: clean, surface: 'mirror', lookState: state.look, catalog: Object.values(state.items).map(({ itemId, title, category, slot, source: itemSource }) => ({ itemId, title, category, slot, source: itemSource })) }),
      });
      const result = await response.json() as AgentTurnResult & { degraded?: boolean };
      if (!response.ok || !Array.isArray(result.actions)) throw new Error('Agent unavailable');
      setUiState('executing');
      for (const action of result.actions as AgentAction[]) interactionBus.dispatch(action, source === 'voice' ? 'voice' : 'agent');
      void recordSignals(result.intentSignals || [], source === 'voice' ? 'voice' : 'agent', locale);
      setNotice(result.reply.text);
      setUiState(result.degraded ? 'degraded' : 'ready');
      if (source === 'voice' && result.reply.speak) {
        const audioResponse = await fetch('/api/voice/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: result.reply.text, locale }) });
        if (audioResponse.ok) {
          const audioUrl = URL.createObjectURL(await audioResponse.blob());
          const audio = new Audio(audioUrl);
          audio.onended = () => URL.revokeObjectURL(audioUrl);
          void audio.play().catch(() => URL.revokeObjectURL(audioUrl));
        }
      }
    } catch {
      setUiState('degraded');
      setNotice('The agent is unavailable. Buttons, gestures, and the local mirror still work.');
    }
  }, [locale, recordSignals]);

  const submitCommand = (event: React.FormEvent) => {
    event.preventDefault();
    const value = command;
    setCommand('');
    void runAgent(value, 'text');
  };

  const toggleVoice = useCallback(async () => {
    if (recorderRef.current?.state === 'recording') { recorderRef.current.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setUiState('degraded'); setNotice('Voice recording is not supported here. Type your command instead.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const preferred = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType: preferred });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        if (voiceTimerRef.current) clearTimeout(voiceTimerRef.current);
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        setRecording(false);
        setUiState('understanding');
        setNotice('Transcribing securely…');
        const audio = new Blob(chunks, { type: preferred });
        const form = new FormData();
        form.set('audio', audio, 'command.webm');
        form.set('locale', locale);
        try {
          const response = await fetch('/api/voice/transcribe', { method: 'POST', body: form });
          const result = await response.json() as { transcript?: string };
          if (!response.ok || !result.transcript) throw new Error('Transcription unavailable');
          await runAgent(result.transcript, 'voice');
        } catch { setUiState('degraded'); setNotice('Voice is unavailable. Add SARVAM_API_KEY or type the command.'); }
      };
      recorder.start(250);
      recorderRef.current = recorder;
      setRecording(true);
      setUiState('listening');
      setNotice('Listening… tap again to stop. Maximum 15 seconds.');
      voiceTimerRef.current = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 15_000);
    } catch { setUiState('degraded'); setNotice('Microphone permission was not granted. Type the command instead.'); }
  }, [locale, runAgent]);

  const consumeToken = useCallback(async (token: string) => {
    try {
      const response = await fetch('/api/import/consume', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
      const result = await response.json() as { item?: CatalogItem; error?: string };
      if (!response.ok || !result.item) throw new Error(result.error || 'Import failed');
      useLookStore.getState().addItem(result.item, false);
      if (result.item.importStatus === 'ready' && result.item.slot) interactionBus.dispatch({ type: 'mutate_look', mutation: { op: 'stack_item', slot: result.item.slot, itemId: result.item.itemId } }, 'extension');
      setNotice(result.item.importStatus === 'ready' ? `${result.item.title} arrived from the browser extension.` : `${result.item.title} was saved, but did not pass the live-render quality gate.`);
    } catch (error) { setUiState('degraded'); setNotice(error instanceof Error ? error.message : 'The import token could not be used.'); }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('import');
    if (token) { window.setTimeout(() => void consumeToken(token), 0); params.delete('import'); window.history.replaceState({}, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`); }
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('wearirl-imports') : null;
    const onImport = (value: unknown) => { if (typeof value === 'object' && value && 'token' in value && typeof value.token === 'string') void consumeToken(value.token); };
    if (channel) channel.onmessage = (event) => onImport(event.data);
    const onMessage = (event: MessageEvent) => { if (event.origin === window.location.origin && event.data?.type === 'WEARIRL_IMPORT_TOKEN') onImport(event.data); };
    window.addEventListener('message', onMessage);
    return () => { channel?.close(); window.removeEventListener('message', onMessage); };
  }, [consumeToken]);

  useEffect(() => {
    const stack = look.slots[focusedSlot];
    if (!stack || stack.itemIds.length < 2) return;
    for (const delta of [-1, 1]) {
      const index = (stack.activeIndex + delta + stack.itemIds.length) % stack.itemIds.length;
      const url = items[stack.itemIds[index]]?.assetUrl;
      if (url) { const image = new Image(); image.src = url; }
    }
  }, [look, focusedSlot, items]);

  const handleStart = (mode: MotionConsentMode) => {
    if (!isWebGL2Supported()) { setGlUnsupported(true); return; }
    setGlUnsupported(false);
    setMotionMode(mode);
    setNotice(mode === 'natural' ? 'Choose a product to begin natural motion.' : 'Private camera active. Visual try-on is disabled unless the experimental local renderer is enabled.');
    void camera.start();
  };

  const visibleProducts = Object.values(items).filter((item) => item.slot === focusedSlot);
  const activeStack = look.slots[focusedSlot];
  const activeId = activeItemId(look, focusedSlot);
  const motionUnavailable = motionMode === 'natural' && (motion.phase === 'unavailable' || motion.phase === 'error');
  const motionPhaseLabel = motion.phase === 'idle' ? 'Choose a product'
    : motion.phase === 'authorizing' ? 'Authorizing session…'
      : motion.phase === 'connecting' ? 'Connecting mirror…'
        : motion.phase === 'queued' ? 'Warming motion model…'
          : motion.phase === 'mapping' ? 'Applying look…'
            : motion.phase === 'live' ? 'Natural motion live'
              : motion.phase === 'unavailable' ? 'Natural motion unavailable'
                : 'Connection needs attention';
  const statusLabel = uiState === 'ready'
    ? motionMode === 'natural'
      ? motionPhaseLabel
      : 'Private camera'
    : uiState === 'listening' ? 'Listening…' : uiState === 'understanding' ? 'Understanding…' : uiState === 'executing' ? 'Mapping…' : uiState === 'gesture' ? 'Gesture detected' : 'Local fallback';

  return (
    <main className="min-h-dvh bg-bone">
      <video ref={videoRef} playsInline muted autoPlay aria-hidden className="pointer-events-none absolute h-px w-px opacity-0" />
      {live ? (
        <div className="relative min-h-dvh bg-stage lg:grid lg:grid-cols-[minmax(0,1fr)_390px]">
          <div className="relative min-h-dvh overflow-hidden">
            <canvas ref={canvasRef} className={`block h-dvh w-full bg-stage transition-opacity duration-300 ${motion.remoteStream ? 'opacity-0' : 'opacity-100'}`} aria-label="Live wearIRL camera mirror" />
            <video ref={remoteVideoRef} playsInline muted autoPlay className={`absolute inset-0 h-full w-full bg-stage object-cover transition-opacity duration-300 ${motion.remoteStream ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-label="AI-generated natural motion try-on" />
            {debug ? <DebugOverlay stats={stats} /> : null}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-4 sm:p-6">
              <div className="bg-black/48 px-4 py-2 text-xs font-semibold tracking-[0.16em] text-white uppercase backdrop-blur-md">wearIRL</div>
              <button type="button" onClick={camera.stop} className="pointer-events-auto border border-white/20 bg-black/45 px-4 py-2 text-xs text-white backdrop-blur-md hover:bg-black/60">Stop camera</button>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-4 p-4 text-white sm:p-6">
              <div className="max-w-sm bg-black/62 px-3 py-2 text-[11px] leading-4 backdrop-blur-md">
                <strong className="block text-xs font-medium">{motionMode === 'natural' ? 'GENERATIVE MOTION' : 'PRIVATE CAMERA'}</strong>
                <span className="text-white/75">{motionMode === 'natural'
                  ? motion.phase === 'idle' ? 'Select a product to start'
                    : motion.phase === 'unavailable' ? 'Add DECART_API_KEY to enable'
                      : motion.phase === 'error' ? 'Session needs attention'
                        : motion.phase.replaceAll('_', ' ')
                  : 'No video leaves this device'}</span>
              </div>
              {motion.quality ? <span className="bg-black/62 px-3 py-2 text-[10px] tracking-[0.14em] uppercase backdrop-blur-md">Connection {motion.quality}</span> : null}
            </div>
          </div>

          <aside className="absolute inset-x-0 bottom-0 z-20 flex max-h-[58dvh] flex-col border-t border-white/10 bg-bone/96 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:relative lg:inset-auto lg:max-h-dvh lg:border-t-0 lg:border-l lg:border-line lg:bg-bone">
            <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3.5">
              <div><p className="text-[10px] tracking-[0.18em] text-ink-muted uppercase">Motion mirror</p><p className="mt-0.5 text-sm font-medium">{statusLabel}</p></div>
              <div className={`h-2.5 w-2.5 rounded-full ${uiState === 'degraded' || motionUnavailable ? 'bg-amber-500' : uiState === 'listening' ? 'animate-pulse bg-red-500' : 'bg-accent'}`} aria-hidden />
            </div>

            <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-2" aria-label="Look slots">
              {SLOT_IDS.map((slot) => {
                const selected = focusedSlot === slot;
                const count = look.slots[slot]?.itemIds.length ?? 0;
                return <button key={slot} type="button" onClick={() => interactionBus.dispatch({ type: 'mutate_look', mutation: { op: 'focus_slot', slot } }, 'manual')} className={`shrink-0 px-3 py-2 text-xs transition-colors ${selected ? 'bg-ink text-white' : 'text-ink-muted hover:bg-bone-deep'}`}>{SLOT_LABELS[slot]}{count ? ` · ${count}` : ''}</button>;
              })}
            </div>

            <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
              <button type="button" aria-label="Previous item" disabled={!activeStack?.itemIds.length} onClick={() => interactionBus.dispatch({ type: 'mutate_look', mutation: { op: 'cycle_slot', slot: focusedSlot, direction: 'previous' } }, 'manual')} className="h-9 w-9 border border-line text-lg disabled:opacity-30">←</button>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{activeId ? items[activeId]?.title : `No ${SLOT_LABELS[focusedSlot].toLowerCase()} stacked`}</p><p className="text-[11px] text-ink-muted">{activeStack?.itemIds.length ? `${(activeStack.activeIndex ?? 0) + 1} of ${activeStack.itemIds.length} · swipe to change` : 'Add a product below'}</p></div>
              <button type="button" aria-label="Next item" disabled={!activeStack?.itemIds.length} onClick={() => interactionBus.dispatch({ type: 'mutate_look', mutation: { op: 'cycle_slot', slot: focusedSlot, direction: 'next' } }, 'manual')} className="h-9 w-9 border border-line text-lg disabled:opacity-30">→</button>
              {activeId ? <button type="button" aria-label="Remove active item" onClick={() => interactionBus.dispatch({ type: 'mutate_look', mutation: { op: 'remove_item', slot: focusedSlot, itemId: activeId } }, 'manual')} className="px-2 text-xs text-ink-muted hover:text-ink">Remove</button> : null}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              <div className="grid grid-cols-3 gap-2">
                {visibleProducts.map((item) => {
                  const stacked = Boolean(activeStack?.itemIds.includes(item.itemId));
                  const activeItem = activeId === item.itemId;
                  return <button key={item.itemId} type="button" disabled={item.importStatus !== 'ready'} onClick={() => interactionBus.dispatch({ type: 'mutate_look', mutation: stacked ? { op: 'activate_item', slot: focusedSlot, itemId: item.itemId } : { op: 'stack_item', slot: focusedSlot, itemId: item.itemId } }, 'manual')} className={`group min-w-0 border p-2 text-left transition-colors disabled:opacity-45 ${activeItem ? 'border-accent bg-white' : 'border-line bg-bone hover:border-ink-muted'}`}>
                    <span className="flex aspect-square items-center justify-center overflow-hidden bg-white"><img src={item.assetUrl} alt="" className="h-full w-full object-contain transition-transform group-hover:scale-105" /></span>
                    <span className="mt-2 block truncate text-[11px] font-medium">{item.title}</span><span className="block text-[10px] text-ink-muted">{activeItem ? 'Wearing' : stacked ? 'In stack' : 'Add +'}</span>
                  </button>;
                })}
              </div>
            </div>

            <div className="shrink-0 border-t border-line p-3">
              <form onSubmit={submitCommand} className="flex border border-line bg-white focus-within:border-ink">
                <label htmlFor="wearirl-command" className="sr-only">Command wearIRL</label>
                <input id="wearirl-command" value={command} onChange={(event) => setCommand(event.target.value)} placeholder="Search Zara, add a jacket, next…" maxLength={500} className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm outline-none" />
                <select aria-label="Command language" value={locale} onChange={(event) => setLocale(event.target.value as SupportedLocale)} className="border-l border-line bg-transparent px-2 text-xs outline-none">{Object.entries(localeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                <button type="submit" className="bg-ink px-3 text-sm text-white">Run</button>
              </form>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <button type="button" onClick={() => void toggleVoice()} className={`border px-2 py-2 text-xs ${recording ? 'border-red-500 bg-red-50 text-red-700' : 'border-line hover:border-ink'}`}>{recording ? 'Stop voice' : 'Voice'}</button>
                <button type="button" aria-pressed={gestureEnabled} onClick={() => { setGestureEnabled((value) => !value); setNotice(!gestureEnabled ? 'Gesture mode on. Open your palm and swipe.' : 'Gesture mode off.'); }} className={`border px-2 py-2 text-xs ${gestureEnabled ? 'border-accent bg-blue-50 text-accent' : 'border-line hover:border-ink'}`}>Gestures {gestureEnabled ? 'on' : 'off'}</button>
                <button type="button" onClick={() => void captureLook()} className="bg-accent px-2 py-2 text-xs text-white">Capture & share</button>
              </div>
              <div className="mt-2 flex items-start justify-between gap-3"><p role="status" aria-live="polite" className="min-h-8 flex-1 text-[11px] leading-4 text-ink-muted">{notice}</p>{shareUrl ? <button type="button" onClick={() => void copyShareUrl()} className="shrink-0 text-[11px] font-medium text-accent">Copy link</button> : null}</div>
            </div>
          </aside>
        </div>
      ) : (
        <ConsentGate status={glUnsupported ? 'unsupported' : camera.status} error={glUnsupported ? 'This browser or device does not support WebGL2.' : camera.error} onStart={handleStart} />
      )}
      {!hydrated ? <div className="fixed inset-0 z-50 bg-bone" aria-hidden /> : null}
    </main>
  );
}
