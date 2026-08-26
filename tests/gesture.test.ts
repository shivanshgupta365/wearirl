import { describe, expect, it } from 'vitest';
import { SwipeGestureDetector } from '@/lib/vision/gesture';
import type { Landmark, VisionSnapshot } from '@/lib/vision/types';

function openHand(wristX: number, wristY = 0.5): Landmark[] {
  const hand = Array.from({ length: 21 }, () => ({ x: wristX, y: wristY }));
  for (const [tip, pip, offset] of [[8, 6, -0.16], [12, 10, -0.19], [16, 14, -0.17], [20, 18, -0.14]] as const) {
    hand[pip] = { x: wristX, y: wristY + offset / 2 };
    hand[tip] = { x: wristX, y: wristY + offset };
  }
  return hand;
}

const snapshot = (x: number): VisionSnapshot => ({ timestamp: 0, handLandmarks: [openHand(x)], handedness: ['Right'] });

describe('swipe gesture detector', () => {
  it('maps mirrored swipe left to next and enforces cooldown', () => {
    const detector = new SwipeGestureDetector();
    expect(detector.update(snapshot(0.35), 0)).toBeNull();
    expect(detector.update(snapshot(0.55), 220)).toBe('next');
    expect(detector.update(snapshot(0.35), 300)).toBeNull();
  });

  it('rejects excessive vertical drift', () => {
    const detector = new SwipeGestureDetector();
    detector.update({ timestamp: 0, handLandmarks: [openHand(0.35, 0.35)] }, 0);
    expect(detector.update({ timestamp: 0, handLandmarks: [openHand(0.55, 0.55)] }, 220)).toBeNull();
  });
});
