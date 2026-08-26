export type VisionNeed = 'face' | 'pose' | 'hands' | 'segmentation';
export type DeviceTier = 'A' | 'B' | 'C';

export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface SegmentationSnapshot {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface VisionSnapshot {
  timestamp: number;
  faceLandmarks?: Landmark[];
  faceMatrix?: number[];
  poseLandmarks?: Landmark[];
  handLandmarks?: Landmark[][];
  handedness?: Array<'Left' | 'Right'>;
  segmentation?: SegmentationSnapshot;
}

export interface VisionInitOptions {
  tier: DeviceTier;
  needs: Set<VisionNeed>;
}

export interface VisionSource {
  init(options: VisionInitOptions): Promise<void>;
  submit(frame: ImageBitmap, timestamp: number): void;
  latest(): VisionSnapshot | null;
  dispose(): void;
}
