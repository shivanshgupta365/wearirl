import { closeVisionTasks, reconcileVisionTasks, snapshotFromResults, type VisionTasks } from '@/lib/vision/tasks';
import type { VisionInitOptions, VisionSnapshot, VisionSource } from '@/lib/vision/types';

export class MainThreadVisionSource implements VisionSource {
  private tasks: VisionTasks = {};
  private snapshot: VisionSnapshot | null = null;
  private busy = false;
  private configuring = false;
  private disposed = false;
  private initChain: Promise<void> = Promise.resolve();

  async init(options: VisionInitOptions): Promise<void> {
    if (this.disposed) throw new Error('Vision source is disposed');
    const configure = this.initChain.then(async () => {
      if (this.disposed) throw new Error('Vision source is disposed');
      this.configuring = true;
      try {
        const next = await reconcileVisionTasks(this.tasks, options);
        if (this.disposed) {
          this.tasks = next;
          return;
        }
        this.tasks = next;
        this.snapshot = null;
      } finally {
        this.configuring = false;
        if (this.disposed) {
          closeVisionTasks(this.tasks);
          this.tasks = {};
        }
      }
    });
    this.initChain = configure.catch(() => undefined);
    await configure;
  }

  submit(frame: ImageBitmap, timestamp: number): void {
    if (this.disposed || this.configuring || this.busy) {
      frame.close();
      return;
    }
    this.busy = true;
    try {
      const face = this.tasks.face?.detectForVideo(frame, timestamp);
      const pose = this.tasks.pose?.detectForVideo(frame, timestamp);
      const hands = this.tasks.hands?.detectForVideo(frame, timestamp);
      // Run segmentation last so no later inference can throw while its MPMask
      // is waiting to be copied and closed.
      const segmentation = this.tasks.segmenter?.segmentForVideo(frame, timestamp);
      this.snapshot = snapshotFromResults(timestamp, face, pose, segmentation, hands);
    } catch (error) {
      console.warn('[vision] frame inference failed', error);
    } finally {
      frame.close();
      this.busy = false;
    }
  }

  latest(): VisionSnapshot | null {
    return this.snapshot;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.configuring) {
      closeVisionTasks(this.tasks);
      this.tasks = {};
    }
    this.snapshot = null;
  }
}
