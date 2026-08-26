'use client';

import { MainThreadVisionSource } from '@/lib/vision/mainthread';
import type { VisionInitOptions, VisionSnapshot, VisionSource } from '@/lib/vision/types';

interface PendingInit {
  resolve(): void;
  reject(error: Error): void;
  timeout: ReturnType<typeof setTimeout>;
}

export class WorkerVisionSource implements VisionSource {
  private worker: Worker;
  private snapshot: VisionSnapshot | null = null;
  private configured = false;
  private configuring = false;
  private inFlight = false;
  private disposed = false;
  private nextRequestId = 1;
  private latestInitId = 0;
  private pendingInits = new Map<number, PendingInit>();
  private terminateTimer: ReturnType<typeof setTimeout> | null = null;
  private terminated = false;

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event) => this.handleMessage(event.data);
    this.worker.onerror = (event) => {
      const error = new Error(event.message || 'Vision worker failed');
      this.rejectPending(error);
      this.configured = false;
      this.configuring = false;
      this.inFlight = false;
    };
  }

  async init(options: VisionInitOptions): Promise<void> {
    if (this.disposed) throw new Error('Vision source is disposed');
    const id = this.nextRequestId++;
    this.latestInitId = id;
    this.configuring = true;
    const result = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.finishInit(id, new Error('Vision worker initialization timed out'));
      }, 15_000);
      this.pendingInits.set(id, { resolve, reject, timeout });
    });
    try {
      this.worker.postMessage({ type: 'init', id, options: { ...options, needs: [...options.needs] } });
    } catch (error) {
      this.finishInit(id, error instanceof Error ? error : new Error(String(error)));
    }
    await result;
  }

  submit(frame: ImageBitmap, timestamp: number): void {
    if (this.disposed || !this.configured || this.configuring || this.inFlight) {
      frame.close();
      return;
    }
    const id = this.nextRequestId++;
    this.inFlight = true;
    try {
      this.worker.postMessage({ type: 'frame', id, frame, timestamp }, [frame]);
    } catch {
      this.inFlight = false;
      frame.close();
    }
  }

  latest(): VisionSnapshot | null {
    return this.snapshot;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rejectPending(new Error('Vision source was disposed'));
    try {
      // Give MediaPipe a bounded window to close its graphs before forcing the
      // worker down. Immediate termination strands WASM/GPU resources.
      this.worker.postMessage({ type: 'dispose' });
      this.terminateTimer = setTimeout(() => this.terminate(), 500);
    } catch {
      this.terminate();
    }
    this.snapshot = null;
  }

  private handleMessage(message: { type?: string; id?: number; snapshot?: VisionSnapshot; error?: string }): void {
    if (message.type === 'ready' && typeof message.id === 'number') {
      this.snapshot = null;
      this.configured = true;
      this.finishInit(message.id);
      return;
    }
    if (message.type === 'init-error' && typeof message.id === 'number') {
      this.finishInit(message.id, new Error(message.error || 'Vision worker initialization failed'));
      return;
    }
    if (message.type === 'snapshot') {
      this.inFlight = false;
      if (!this.disposed && message.snapshot) this.snapshot = message.snapshot;
      return;
    }
    if (message.type === 'frame-error') {
      this.inFlight = false;
      return;
    }
    if (message.type === 'disposed') this.terminate();
    if (message.type === 'worker-error') {
      this.inFlight = false;
      this.rejectPending(new Error(message.error || 'Vision worker failed'));
    }
  }

  private finishInit(id: number, error?: Error): void {
    const pending = this.pendingInits.get(id);
    if (!pending) return;
    clearTimeout(pending.timeout);
    this.pendingInits.delete(id);
    if (id === this.latestInitId) this.configuring = false;
    if (error) pending.reject(error); else pending.resolve();
  }

  private rejectPending(error: Error): void {
    for (const [id, pending] of this.pendingInits) {
      clearTimeout(pending.timeout);
      pending.reject(error);
      this.pendingInits.delete(id);
    }
  }

  private terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    if (this.terminateTimer) clearTimeout(this.terminateTimer);
    this.terminateTimer = null;
    this.worker.terminate();
  }
}

export function createVisionSource(): VisionSource {
  if (typeof Worker !== 'undefined') {
    try {
      return new WorkerVisionSource();
    } catch {
      // Older Safari and embedded contexts can reject module workers.
    }
  }
  return new MainThreadVisionSource();
}
