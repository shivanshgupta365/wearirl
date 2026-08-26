import type { Landmark, VisionSnapshot } from '@/lib/vision/types';

export interface FaceTransform {
  x: number;
  y: number;
  scale: number;
  roll: number;
  yaw: number;
  pitch: number;
}

export interface OverlayTransform {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity?: number;
}

export interface TorsoTransform extends OverlayTransform {
  shoulderTilt: number;
  corners: [[number, number], [number, number], [number, number], [number, number]];
}

const point = (landmarks: Landmark[], index: number): Landmark | null => landmarks[index] ?? null;

export function deriveFaceTransform(snapshot: VisionSnapshot | null): FaceTransform | null {
  if (!snapshot) return null;
  const landmarks = snapshot.faceLandmarks;
  if (!landmarks || landmarks.length < 264) return null;
  const leftEye = point(landmarks, 33);
  const rightEye = point(landmarks, 263);
  const bridge = point(landmarks, 168);
  if (!leftEye || !rightEye || !bridge) return null;

  const dx = rightEye.x - leftEye.x;
  const dy = rightEye.y - leftEye.y;
  const eyeDistance = Math.max(0.001, Math.hypot(dx, dy));
  const roll = Math.atan2(dy, dx);
  const midpointX = (leftEye.x + rightEye.x) / 2;
  const midpointY = (leftEye.y + rightEye.y) / 2;
  const yaw = Math.max(-1, Math.min(1, (bridge.x - midpointX) / eyeDistance));
  const pitch = Math.max(-1, Math.min(1, (bridge.y - midpointY) / eyeDistance));
  return {
    x: bridge.x,
    y: bridge.y,
    scale: eyeDistance,
    roll,
    yaw,
    pitch,
  };
}

export function indexPoint(snapshot: VisionSnapshot, index: number): Landmark | null {
  return snapshot.faceLandmarks?.[index] ?? null;
}

export function deriveHeadTransform(snapshot: VisionSnapshot | null): OverlayTransform | null {
  const face = deriveFaceTransform(snapshot);
  if (!face) return null;
  const width = Math.min(0.72, face.scale * 3.05 * (1 - Math.abs(face.yaw) * 0.08));
  return { x: face.x, y: face.y - face.scale * 1.28, width, height: width * 0.62, rotation: face.roll };
}

export function deriveTorsoTransform(snapshot: VisionSnapshot | null): TorsoTransform | null {
  const landmarks = snapshot?.poseLandmarks;
  if (!landmarks || landmarks.length < 25) return null;
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) return null;
  if ([leftShoulder, rightShoulder, leftHip, rightHip].some((landmark) => (landmark.visibility ?? 1) < 0.35)) return null;
  const shoulderX = (leftShoulder.x + rightShoulder.x) / 2;
  const shoulderY = (leftShoulder.y + rightShoulder.y) / 2;
  const hipX = (leftHip.x + rightHip.x) / 2;
  const hipY = (leftHip.y + rightHip.y) / 2;
  const shoulderWidth = Math.hypot(rightShoulder.x - leftShoulder.x, rightShoulder.y - leftShoulder.y);
  const torsoLength = Math.hypot(hipX - shoulderX, hipY - shoulderY);
  if (shoulderWidth < 0.05 || torsoLength < 0.06) return null;
  const width = Math.min(0.9, shoulderWidth * 1.42);
  const height = Math.min(1.05, torsoLength * 1.46);
  const rotation = Math.atan2(rightShoulder.y - leftShoulder.y, rightShoulder.x - leftShoulder.x);
  const topY = shoulderY - torsoLength * 0.12;
  const bottomY = topY + height;
  const topLeft: [number, number] = [shoulderX - width / 2, topY];
  const topRight: [number, number] = [shoulderX + width / 2, topY];
  const hipWidth = Math.hypot(rightHip.x - leftHip.x, rightHip.y - leftHip.y) * 1.24;
  const bottomLeft: [number, number] = [hipX - hipWidth / 2, bottomY];
  const bottomRight: [number, number] = [hipX + hipWidth / 2, bottomY];
  return { x: (shoulderX + hipX) / 2, y: (topY + bottomY) / 2, width, height, rotation, shoulderTilt: rotation, corners: [topLeft, topRight, bottomLeft, bottomRight] };
}

const TIP_JOINTS = [[4, 3], [8, 7], [12, 11], [16, 15], [20, 19]] as const;

export function deriveNailTransforms(snapshot: VisionSnapshot | null): OverlayTransform[] {
  const hands = snapshot?.handLandmarks ?? [];
  return hands.flatMap((landmarks) => TIP_JOINTS.flatMap(([tipIndex, baseIndex]) => {
    const tip = landmarks[tipIndex];
    const base = landmarks[baseIndex];
    if (!tip || !base) return [];
    const segment = Math.max(0.008, Math.hypot(tip.x - base.x, tip.y - base.y));
    const rotation = Math.atan2(tip.y - base.y, tip.x - base.x) + Math.PI / 2;
    return [{ x: tip.x, y: tip.y, width: segment * 0.72, height: segment * 1.05, rotation }];
  }));
}
