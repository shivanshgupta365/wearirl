'use client';

import { useEffect, useRef, useState } from 'react';
import { Compositor } from '@/lib/render/compositor';
import { garmentGrid } from '@/lib/render/garment-grid';
import { deriveFaceTransform, deriveHeadTransform, deriveNailTransforms, deriveTorsoTransform, type FaceTransform } from '@/lib/vision/derive';
import { OneEuro } from '@/lib/vision/filters';
import { SwipeGestureDetector, type GestureDirection } from '@/lib/vision/gesture';
import { createVisionSource } from '@/lib/vision/engine';
import { MainThreadVisionSource } from '@/lib/vision/mainthread';
import { parseVisionNeeds, scheduleVisionNeeds, serializeVisionNeeds } from '@/lib/vision/scheduler';
import type { VisionSource } from '@/lib/vision/types';
import type { SlotId } from '@/lib/look/slots';

export interface EngineStats {
  fps: number;
  frames: number;
  drawMs: number;
  videoWidth: number;
  videoHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  renderer: string;
  visionReady: boolean;
  visionError: string;
  faceDetected: boolean;
  poseDetected: boolean;
  handsDetected: number;
  activeTasks: string;
}

const EMPTY_STATS: EngineStats = {
  fps: 0, frames: 0, drawMs: 0, videoWidth: 0, videoHeight: 0, canvasWidth: 0, canvasHeight: 0,
  renderer: '', visionReady: false, visionError: '', faceDetected: false, poseDetected: false, handsDetected: 0, activeTasks: '',
};

function smoothFace(face: FaceTransform, filters: Record<keyof FaceTransform, OneEuro>, timestampMs: number): FaceTransform {
  const time = timestampMs / 1000;
  return {
    x: filters.x.filter(face.x, time), y: filters.y.filter(face.y, time), scale: filters.scale.filter(face.scale, time),
    roll: filters.roll.filter(face.roll, time), yaw: filters.yaw.filter(face.yaw, time), pitch: filters.pitch.filter(face.pitch, time),
  };
}

export interface EngineLayer {
  itemId: string;
  url: string;
  widthRatio?: number;
  lengthRatio?: number;
  offsetY?: number;
}

interface Options {
  video: React.RefObject<HTMLVideoElement | null>;
  canvas: React.RefObject<HTMLCanvasElement | null>;
  active: boolean;
  collectStats?: boolean;
  layers?: Partial<Record<SlotId, EngineLayer>>;
  gestureEnabled?: boolean;
  interactionBusy?: boolean;
  onGesture?: (direction: GestureDirection) => void;
}

export function useMirrorEngine({ video, canvas, active, collectStats = false, layers = {}, gestureEnabled = false, interactionBusy = false, onGesture }: Options) {
  const [stats, setStats] = useState<EngineStats>(EMPTY_STATS);
  const needsKey = serializeVisionNeeds(scheduleVisionNeeds({
    face: Boolean(layers.eyes || layers.head),
    hands: Boolean(layers.hands),
    pose: Boolean(layers.torso),
    gesture: gestureEnabled,
  }));
  const layersRef = useRef(layers);
  const gestureRef = useRef({ enabled: gestureEnabled, busy: interactionBusy, onGesture });
  const collectStatsRef = useRef(collectStats);
  const desiredNeedsKeyRef = useRef(needsKey);
  const runtimeRef = useRef<{ configure(needsKey: string): void } | null>(null);
  useEffect(() => { layersRef.current = layers; }, [layers]);
  useEffect(() => { gestureRef.current = { enabled: gestureEnabled, busy: interactionBusy, onGesture }; }, [gestureEnabled, interactionBusy, onGesture]);
  useEffect(() => { collectStatsRef.current = collectStats; }, [collectStats]);

  useEffect(() => {
    desiredNeedsKeyRef.current = needsKey;
    runtimeRef.current?.configure(needsKey);
  }, [needsKey]);

  useEffect(() => {
    const videoEl = video.current;
    const canvasEl = canvas.current;
    if (!videoEl || !canvasEl || !active) return;
    let disposed = false;
    let rafId = 0;
    let rvfcId = 0;
    let compositor: Compositor;
    try { compositor = new Compositor(canvasEl, { mirror: true }); }
    catch (error) { console.error('[mirror] compositor init failed', error); return; }
    let rendererName = compositor.rendererInfo();

    let vision: VisionSource = createVisionSource();
    let visionReady = false;
    let visionError = '';
    let activeNeedsKey = 'none';
    let activeNeeds = parseVisionNeeds(activeNeedsKey);
    let configureRevision = 0;
    let configureChain: Promise<void> = Promise.resolve();
    let bitmapPending = false;
    let cvFrame = 0;
    const filters = {
      x: new OneEuro(1.1, 0.008), y: new OneEuro(1.1, 0.008), scale: new OneEuro(1.2, 0.01),
      roll: new OneEuro(1.4, 0.01), yaw: new OneEuro(1.2, 0.01), pitch: new OneEuro(1.2, 0.01),
    };
    const gesture = new SwipeGestureDetector();
    const loaded = new Map<string, string>();
    const images = new Map<string, { width: number; height: number }>();

    const handleContextLost = (event: Event) => {
      event.preventDefault();
    };
    const handleContextRestored = () => {
      if (disposed) return;
      compositor.dispose({ skipResourceDeletion: true });
      try {
        compositor = new Compositor(canvasEl, { mirror: true });
        rendererName = compositor.rendererInfo();
        loaded.clear();
        images.clear();
        compositor.resize();
      } catch (error) {
        console.error('[mirror] compositor restore failed', error);
      }
    };
    canvasEl.addEventListener('webglcontextlost', handleContextLost);
    canvasEl.addEventListener('webglcontextrestored', handleContextRestored);

    const syncAssets = () => {
      for (const layer of Object.values(layersRef.current)) {
        if (!layer || loaded.get(layer.itemId) === layer.url) continue;
        loaded.set(layer.itemId, layer.url);
        const image = new Image();
        if (!layer.url.startsWith('data:') && !layer.url.startsWith('/')) image.crossOrigin = 'anonymous';
        image.onload = () => {
          if (disposed) return;
          const width = image.naturalWidth || 512;
          const height = image.naturalHeight || 512;
          images.set(layer.itemId, { width, height });
          compositor.setLayerAsset(layer.itemId, { source: image, width, height });
        };
        image.onerror = () => loaded.delete(layer.itemId);
        image.src = layer.url;
      }
    };

    const configureVision = (nextNeedsKey: string) => {
      const revision = ++configureRevision;
      visionReady = false;
      visionError = '';
      cvFrame = 0;
      compositor.setSegmentationMask(undefined);
      configureChain = configureChain.catch(() => undefined).then(async () => {
        if (disposed || revision !== configureRevision) return;
        const nextNeeds = parseVisionNeeds(nextNeedsKey);
        try {
          await vision.init({ tier: 'A', needs: nextNeeds });
        } catch (error) {
          if (disposed || revision !== configureRevision) return;
          vision.dispose();
          vision = new MainThreadVisionSource();
          try {
            await vision.init({ tier: 'B', needs: nextNeeds });
          } catch (fallbackError) {
            if (disposed || revision !== configureRevision) return;
            visionError = fallbackError instanceof Error ? fallbackError.message : String(error);
            console.warn('[vision] unavailable', fallbackError);
            return;
          }
        }
        if (disposed || revision !== configureRevision) return;
        activeNeeds = nextNeeds;
        activeNeedsKey = nextNeedsKey;
        visionReady = true;
      });
    };
    const runtime = { configure: configureVision };
    runtimeRef.current = runtime;
    configureVision(desiredNeedsKeyRef.current);

    const resizeObserver = new ResizeObserver(() => compositor.resize());
    resizeObserver.observe(canvasEl);
    compositor.resize();
    let frames = 0;
    let windowFrames = 0;
    let windowStart = performance.now();
    let drawMs = 0;

    const renderFrame = (timestampMs = performance.now()) => {
      if (disposed) return;
      const started = performance.now();
      syncAssets();
      cvFrame += 1;
      const cvEvery = activeNeeds.has('segmentation') ? 2 : 1;
      if (visionReady && activeNeeds.size > 0 && !bitmapPending && cvFrame % cvEvery === 0 && 'createImageBitmap' in window && videoEl.readyState >= 2) {
        bitmapPending = true;
        void createImageBitmap(videoEl)
          .then((bitmap) => {
            if (disposed || !visionReady) {
              bitmap.close();
              return;
            }
            try {
              vision.submit(bitmap, timestampMs);
            } catch {
              bitmap.close();
            }
          })
          .catch(() => undefined)
          .finally(() => { bitmapPending = false; });
      }
      const snapshot = visionReady ? vision.latest() : null;
      const rawFace = deriveFaceTransform(snapshot);
      const face = rawFace ? smoothFace(rawFace, filters, timestampMs) : null;
      const current = layersRef.current;
      compositor.clear();
      compositor.drawVideo(videoEl);

      const torso = current.torso && deriveTorsoTransform(snapshot);
      if (snapshot?.segmentation) compositor.setSegmentationMask(snapshot.segmentation);
      if (current.torso && torso && images.has(current.torso.itemId)) {
        const adjusted = {
          ...torso,
          corners: torso.corners.map(([x, y]) => [x, y + (current.torso?.offsetY ?? 0) * torso.height * 0.25]) as typeof torso.corners,
        };
        compositor.drawMeshOverlay(videoEl, current.torso.itemId, garmentGrid(adjusted), 0.96);
      }
      if (current.torso) compositor.drawMaskedVideo(videoEl, 'skin');

      if (current.head && face && images.has(current.head.itemId)) {
        const transform = deriveHeadTransform({ ...snapshot!, faceLandmarks: snapshot?.faceLandmarks });
        if (transform) compositor.drawOverlay(videoEl, current.head.itemId, { ...transform, width: transform.width * (current.head.widthRatio ?? 1), height: transform.height * (current.head.lengthRatio ?? 1), y: transform.y + (current.head.offsetY ?? 0) * transform.height });
      }

      if (current.eyes && face) {
        const image = images.get(current.eyes.itemId);
        if (image) {
          const width = Math.min(0.9, face.scale * (current.eyes.widthRatio ?? 1) * (1 - Math.abs(face.yaw) * 0.08));
          const imageAspect = image.width / Math.max(1, image.height);
          const height = width * (videoEl.videoWidth / Math.max(1, videoEl.videoHeight)) / imageAspect;
          compositor.drawOverlay(videoEl, current.eyes.itemId, { x: face.x, y: face.y + (current.eyes.offsetY ?? 0) * height, width, height, rotation: face.roll });
        }
      }

      if (current.hands && images.has(current.hands.itemId)) {
        for (const nail of deriveNailTransforms(snapshot)) compositor.drawOverlay(videoEl, current.hands.itemId, { ...nail, width: nail.width * (current.hands.widthRatio ?? 1), height: nail.height * (current.hands.lengthRatio ?? 1) });
      }
      if (current.torso || current.head || current.eyes) compositor.drawMaskedVideo(videoEl, 'hair');

      if (gestureRef.current.enabled && !gestureRef.current.busy) {
        const direction = gesture.update(snapshot, timestampMs);
        if (direction) gestureRef.current.onGesture?.(direction);
      } else gesture.reset();

      const ended = performance.now();
      frames += 1;
      windowFrames += 1;
      drawMs = drawMs * 0.9 + (ended - started) * 0.1;
      if (ended - windowStart >= 500) {
        const fps = (windowFrames * 1000) / (ended - windowStart);
        windowFrames = 0;
        windowStart = ended;
        if (collectStatsRef.current) setStats({
          fps, frames, drawMs, videoWidth: videoEl.videoWidth, videoHeight: videoEl.videoHeight,
          canvasWidth: canvasEl.width, canvasHeight: canvasEl.height, renderer: rendererName, visionReady, visionError,
          faceDetected: Boolean(face), poseDetected: Boolean(snapshot?.poseLandmarks?.length), handsDetected: snapshot?.handLandmarks?.length ?? 0, activeTasks: activeNeedsKey,
        });
      }
    };

    const hasRvfc = typeof videoEl.requestVideoFrameCallback === 'function';
    const rvfcLoop = () => { renderFrame(performance.now()); if (!disposed) rvfcId = videoEl.requestVideoFrameCallback(rvfcLoop); };
    const rafLoop = () => { renderFrame(performance.now()); if (!disposed) rafId = requestAnimationFrame(rafLoop); };
    if (hasRvfc) rvfcId = videoEl.requestVideoFrameCallback(rvfcLoop); else rafId = requestAnimationFrame(rafLoop);

    return () => {
      disposed = true;
      if (hasRvfc && rvfcId) videoEl.cancelVideoFrameCallback?.(rvfcId);
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      canvasEl.removeEventListener('webglcontextlost', handleContextLost);
      canvasEl.removeEventListener('webglcontextrestored', handleContextRestored);
      if (runtimeRef.current === runtime) runtimeRef.current = null;
      vision.dispose();
      compositor.dispose();
    };
  }, [video, canvas, active]);

  return stats;
}
