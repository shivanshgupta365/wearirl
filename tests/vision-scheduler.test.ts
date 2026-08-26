import { describe, expect, it } from 'vitest';
import { parseVisionNeeds, scheduleVisionNeeds, serializeVisionNeeds } from '@/lib/vision/scheduler';

describe('vision task scheduler', () => {
  it('runs no CV graph without an active renderer or gesture mode', () => {
    const needs = scheduleVisionNeeds({ face: false, hands: false, pose: false, gesture: false });
    expect([...needs]).toEqual([]);
    expect(serializeVisionNeeds(needs)).toBe('none');
  });

  it('loads the minimum graph set for every live category', () => {
    expect([...scheduleVisionNeeds({ face: true, hands: false, pose: false, gesture: false })]).toEqual(['face']);
    expect([...scheduleVisionNeeds({ face: false, hands: false, pose: true, gesture: false })]).toEqual(['pose', 'segmentation']);
    expect([...scheduleVisionNeeds({ face: false, hands: true, pose: false, gesture: false })]).toEqual(['hands']);
  });

  it('shares HandLandmarker between nails and gesture recognition', () => {
    const nails = serializeVisionNeeds(scheduleVisionNeeds({ face: false, hands: true, pose: false, gesture: false }));
    const nailsAndGestures = serializeVisionNeeds(scheduleVisionNeeds({ face: false, hands: true, pose: false, gesture: true }));
    expect(nailsAndGestures).toBe(nails);
    expect([...parseVisionNeeds(nailsAndGestures)]).toEqual(['hands']);
  });

  it('uses a stable canonical key independent of insertion order', () => {
    expect(serializeVisionNeeds(new Set(['segmentation', 'face', 'pose']))).toBe('face,pose,segmentation');
  });
});
