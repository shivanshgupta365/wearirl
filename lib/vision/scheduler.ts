import type { VisionNeed } from '@/lib/vision/types';

const VISION_NEED_ORDER: readonly VisionNeed[] = ['face', 'hands', 'pose', 'segmentation'];

export interface VisionDemand {
  face: boolean;
  hands: boolean;
  pose: boolean;
  gesture: boolean;
}

/**
 * Resolve renderer demand into the smallest CV graph set. Nails and gestures
 * intentionally share one HandLandmarker graph.
 */
export function scheduleVisionNeeds(demand: VisionDemand): Set<VisionNeed> {
  const needs = new Set<VisionNeed>();
  if (demand.face) needs.add('face');
  if (demand.hands || demand.gesture) needs.add('hands');
  if (demand.pose) {
    needs.add('pose');
    needs.add('segmentation');
  }
  return needs;
}

export function serializeVisionNeeds(needs: ReadonlySet<VisionNeed>): string {
  const active = VISION_NEED_ORDER.filter((need) => needs.has(need));
  return active.length > 0 ? active.join(',') : 'none';
}

export function parseVisionNeeds(key: string): Set<VisionNeed> {
  if (!key || key === 'none') return new Set();
  return new Set(
    key
      .split(',')
      .filter((need): need is VisionNeed => VISION_NEED_ORDER.includes(need as VisionNeed)),
  );
}
