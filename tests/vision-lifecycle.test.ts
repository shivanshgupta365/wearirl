import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FaceLandmarker, HandLandmarker, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';
import { WorkerVisionSource } from '@/lib/vision/engine';
import {
  closeVisionTasks,
  reconcileVisionTasks,
  snapshotFromResults,
  type VisionTaskFactory,
} from '@/lib/vision/tasks';

const asTask = <T>(close = vi.fn()) => ({ close } as unknown as T);

function factory(overrides: Partial<VisionTaskFactory> = {}): VisionTaskFactory {
  return {
    resolve: vi.fn(async () => ({} as never)),
    createFace: vi.fn(async () => asTask<FaceLandmarker>()),
    createPose: vi.fn(async () => asTask<PoseLandmarker>()),
    createSegmenter: vi.fn(async () => asTask<ImageSegmenter>()),
    createHands: vi.fn(async () => asTask<HandLandmarker>()),
    ...overrides,
  };
}

describe('MediaPipe result ownership', () => {
  it('copies category-mask bytes before closing the WASM mask', () => {
    const bytes = new Uint8Array([0, 1, 2, 3]);
    const close = vi.fn(() => bytes.fill(9));
    const segmentation = {
      categoryMask: { width: 2, height: 2, getAsUint8Array: () => bytes, close },
    } as unknown as Parameters<typeof snapshotFromResults>[3];

    const snapshot = snapshotFromResults(42, undefined, undefined, segmentation);

    expect(snapshot.segmentation?.data).toEqual(new Uint8Array([0, 1, 2, 3]));
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes the WASM mask even when extracting its bytes throws', () => {
    const close = vi.fn();
    const segmentation = {
      categoryMask: {
        width: 2,
        height: 2,
        getAsUint8Array: () => { throw new Error('detached mask'); },
        close,
      },
    } as unknown as Parameters<typeof snapshotFromResults>[3];

    expect(() => snapshotFromResults(42, undefined, undefined, segmentation)).toThrow('detached mask');
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes every graph even if one graph close fails', () => {
    const closes = [vi.fn(() => { throw new Error('broken close'); }), vi.fn(), vi.fn(), vi.fn()];
    closeVisionTasks({
      face: asTask<FaceLandmarker>(closes[0]),
      pose: asTask<PoseLandmarker>(closes[1]),
      segmenter: asTask<ImageSegmenter>(closes[2]),
      hands: asTask<HandLandmarker>(closes[3]),
    });
    for (const close of closes) expect(close).toHaveBeenCalledOnce();
  });
});

describe('MediaPipe graph reconciliation', () => {
  it('preserves shared graphs, adds missing graphs, and closes only removed graphs', async () => {
    const faceClose = vi.fn();
    const poseClose = vi.fn();
    const segmenterClose = vi.fn();
    const face = asTask<FaceLandmarker>(faceClose);
    const pose = asTask<PoseLandmarker>(poseClose);
    const segmenter = asTask<ImageSegmenter>(segmenterClose);
    const taskFactory = factory({
      createPose: vi.fn(async () => pose),
      createSegmenter: vi.fn(async () => segmenter),
    });

    const expanded = await reconcileVisionTasks(
      { face },
      { tier: 'A', needs: new Set(['face', 'pose', 'segmentation']) },
      taskFactory,
    );
    expect(expanded).toEqual({ face, pose, segmenter });
    expect(faceClose).not.toHaveBeenCalled();
    expect(taskFactory.resolve).toHaveBeenCalledOnce();

    const reduced = await reconcileVisionTasks(
      expanded,
      { tier: 'A', needs: new Set(['face']) },
      taskFactory,
    );
    expect(reduced).toEqual({ face });
    expect(faceClose).not.toHaveBeenCalled();
    expect(poseClose).toHaveBeenCalledOnce();
    expect(segmenterClose).toHaveBeenCalledOnce();
    expect(taskFactory.resolve).toHaveBeenCalledOnce();
  });

  it('rolls back newly created graphs when a later graph fails', async () => {
    const faceClose = vi.fn();
    const poseClose = vi.fn();
    const face = asTask<FaceLandmarker>(faceClose);
    const pose = asTask<PoseLandmarker>(poseClose);
    const taskFactory = factory({
      createPose: vi.fn(async () => pose),
      createSegmenter: vi.fn(async () => { throw new Error('segmenter unavailable'); }),
    });

    await expect(reconcileVisionTasks(
      { face },
      { tier: 'A', needs: new Set(['face', 'pose', 'segmentation']) },
      taskFactory,
    )).rejects.toThrow('segmenter unavailable');
    expect(poseClose).toHaveBeenCalledOnce();
    expect(faceClose).not.toHaveBeenCalled();
  });
});

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  messages: Array<{ message: Record<string, unknown>; transfer?: Transferable[] }> = [];
  terminate = vi.fn();

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: Record<string, unknown>, transfer?: Transferable[]): void {
    this.messages.push({ message, transfer });
  }

  emit(data: Record<string, unknown>): void {
    this.onmessage?.({ data } as MessageEvent);
  }
}

describe('vision worker lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    FakeWorker.instances = [];
  });

  it('reconfigures one worker and applies one-frame backpressure', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const source = new WorkerVisionSource();
    const worker = FakeWorker.instances[0];

    const firstInit = source.init({ tier: 'A', needs: new Set(['hands']) });
    const firstInitMessage = worker.messages.at(-1)?.message;
    worker.emit({ type: 'ready', id: firstInitMessage?.id });
    await firstInit;

    const secondInit = source.init({ tier: 'A', needs: new Set(['face', 'hands']) });
    const secondInitMessage = worker.messages.at(-1)?.message;
    worker.emit({ type: 'ready', id: secondInitMessage?.id });
    await secondInit;
    expect(FakeWorker.instances).toHaveLength(1);

    const firstFrame = { close: vi.fn() } as unknown as ImageBitmap;
    const droppedFrame = { close: vi.fn() } as unknown as ImageBitmap;
    source.submit(firstFrame, 10);
    source.submit(droppedFrame, 11);
    expect(worker.messages.filter(({ message }) => message.type === 'frame')).toHaveLength(1);
    expect(droppedFrame.close).toHaveBeenCalledOnce();

    const frameMessage = worker.messages.at(-1)?.message;
    worker.emit({ type: 'snapshot', id: frameMessage?.id, snapshot: { timestamp: 10 } });
    source.submit({ close: vi.fn() } as unknown as ImageBitmap, 12);
    expect(worker.messages.filter(({ message }) => message.type === 'frame')).toHaveLength(2);

    source.dispose();
    expect(worker.messages.at(-1)?.message.type).toBe('dispose');
    worker.emit({ type: 'disposed' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
