import type { Landmark, VisionSnapshot } from '@/lib/vision/types';

export type GestureDirection = 'next' | 'previous';

interface Sample { x: number; y: number; time: number }

function distance(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function openPalm(hand: Landmark[]): boolean {
  const wrist = hand[0];
  if (!wrist || hand.length < 21) return false;
  return [[8, 6], [12, 10], [16, 14], [20, 18]].every(([tip, pip]) => distance(hand[tip], wrist) > distance(hand[pip], wrist) * 1.12);
}

export class SwipeGestureDetector {
  private samples: Sample[] = [];
  private cooldownUntil = 0;

  update(snapshot: VisionSnapshot | null, timestampMs: number): GestureDirection | null {
    if (timestampMs < this.cooldownUntil) return null;
    const hand = snapshot?.handLandmarks?.find(openPalm);
    if (!hand) {
      this.samples = [];
      return null;
    }
    const wrist = hand[0];
    // Convert source coordinates to the mirrored screen seen by the user.
    this.samples.push({ x: 1 - wrist.x, y: wrist.y, time: timestampMs });
    this.samples = this.samples.filter((sample) => timestampMs - sample.time <= 450).slice(-14);
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    if (!first || !last || last.time - first.time < 100) return null;
    const dx = last.x - first.x;
    const dy = Math.abs(last.y - first.y);
    const velocity = Math.abs(dx) / ((last.time - first.time) / 1000);
    if (Math.abs(dx) < 0.14 || dy > 0.09 || velocity < 0.42) return null;
    this.cooldownUntil = timestampMs + 800;
    this.samples = [];
    return dx < 0 ? 'next' : 'previous';
  }

  reset(): void {
    this.samples = [];
    this.cooldownUntil = 0;
  }
}
