import { closeVisionTasks, reconcileVisionTasks, snapshotFromResults, type VisionTasks } from '@/lib/vision/tasks';
import type { DeviceTier, VisionNeed } from '@/lib/vision/types';

let tasks: VisionTasks = {};
let disposed = false;
let queue: Promise<void> = Promise.resolve();

type WorkerRequest =
  | { type: 'init'; id: number; options: { tier: DeviceTier; needs: VisionNeed[] } }
  | { type: 'frame'; id: number; frame: ImageBitmap; timestamp: number }
  | { type: 'dispose' };

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

async function handleMessage(message: WorkerRequest): Promise<void> {
  if (disposed) {
    if (message.type === 'frame') message.frame.close();
    return;
  }
  if (message.type === 'init' && message.options) {
    try {
      tasks = await reconcileVisionTasks(tasks, { ...message.options, needs: new Set(message.options.needs) });
      self.postMessage({ type: 'ready', id: message.id });
    } catch (error) {
      self.postMessage({ type: 'init-error', id: message.id, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === 'frame') {
    try {
      const face = tasks.face?.detectForVideo(message.frame, message.timestamp);
      const pose = tasks.pose?.detectForVideo(message.frame, message.timestamp);
      const hands = tasks.hands?.detectForVideo(message.frame, message.timestamp);
      const segmentation = tasks.segmenter?.segmentForVideo(message.frame, message.timestamp);
      const snapshot = snapshotFromResults(message.timestamp, face, pose, segmentation, hands);
      const transfer: Transferable[] = snapshot.segmentation ? [snapshot.segmentation.data.buffer] : [];
      self.postMessage({ type: 'snapshot', id: message.id, snapshot }, { transfer });
    } catch (error) {
      self.postMessage({ type: 'frame-error', id: message.id, error: errorMessage(error) });
    } finally {
      message.frame.close();
    }
    return;
  }
  if (message.type === 'dispose') {
    disposed = true;
    closeVisionTasks(tasks);
    tasks = {};
    self.postMessage({ type: 'disposed' });
    self.close();
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  // An async onmessage handler does not serialize browser events by itself.
  // A queue prevents reconfiguration from racing an in-flight WASM call.
  queue = queue.then(() => handleMessage(message)).catch((error) => {
    if (message.type === 'frame') message.frame.close();
    self.postMessage({ type: 'worker-error', error: errorMessage(error) });
  });
};
