import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  ImageSegmenter,
  PoseLandmarker,
  type FaceLandmarkerResult,
  type HandLandmarkerResult,
  type ImageSegmenterResult,
  type PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { VisionInitOptions, VisionSnapshot } from '@/lib/vision/types';

const WASM_PATH = '/mediapipe/wasm';
const FACE_MODEL = '/mediapipe/face_landmarker.task';
const POSE_MODEL = '/mediapipe/pose_landmarker_lite.task';
const SEGMENTER_MODEL = '/mediapipe/selfie_multiclass_256x256.tflite';
const HAND_MODEL = '/mediapipe/hand_landmarker.task';
let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;

function resolveFileset() {
  filesetPromise ??= FilesetResolver.forVisionTasks(WASM_PATH).catch((error) => {
    filesetPromise = null;
    throw error;
  });
  return filesetPromise;
}

export interface VisionTasks {
  face?: FaceLandmarker;
  pose?: PoseLandmarker;
  segmenter?: ImageSegmenter;
  hands?: HandLandmarker;
}

export interface VisionTaskFactory {
  resolve(): ReturnType<typeof FilesetResolver.forVisionTasks>;
  createFace(wasm: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, options: VisionInitOptions): Promise<FaceLandmarker>;
  createPose(wasm: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, options: VisionInitOptions): Promise<PoseLandmarker>;
  createSegmenter(wasm: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, options: VisionInitOptions): Promise<ImageSegmenter>;
  createHands(wasm: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, options: VisionInitOptions): Promise<HandLandmarker>;
}

const defaultFactory: VisionTaskFactory = {
  resolve: resolveFileset,
  createFace: (wasm, options) => FaceLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate: options.tier === 'A' ? 'GPU' : 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    }),
  createPose: (wasm, options) => PoseLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate: options.tier === 'A' ? 'GPU' : 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputSegmentationMasks: false,
    }),
  createSegmenter: (wasm, options) => ImageSegmenter.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: SEGMENTER_MODEL, delegate: options.tier === 'A' ? 'GPU' : 'CPU' },
      runningMode: 'VIDEO',
      outputCategoryMask: true,
      outputConfidenceMasks: false,
    }),
  createHands: (wasm, options) => HandLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: HAND_MODEL, delegate: options.tier === 'A' ? 'GPU' : 'CPU' },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    }),
};

type VisionTaskKey = keyof VisionTasks;

const TASK_NEEDS: Record<VisionTaskKey, 'face' | 'pose' | 'segmentation' | 'hands'> = {
  face: 'face',
  pose: 'pose',
  segmenter: 'segmentation',
  hands: 'hands',
};

/**
 * Atomically add missing graphs and release only graphs no longer needed.
 * Existing graphs survive category changes, so adding a jacket does not
 * restart face tracking and enabling gestures does not restart nail tracking.
 */
export async function reconcileVisionTasks(
  current: VisionTasks,
  options: VisionInitOptions,
  factory: VisionTaskFactory = defaultFactory,
): Promise<VisionTasks> {
  const next: VisionTasks = {};
  const created: VisionTasks = {};
  const missing = (Object.keys(TASK_NEEDS) as VisionTaskKey[]).filter(
    (key) => options.needs.has(TASK_NEEDS[key]) && !current[key],
  );

  try {
    if (missing.length > 0) {
      const wasm = await factory.resolve();
      for (const key of missing) {
        if (key === 'face') created.face = await factory.createFace(wasm, options);
        if (key === 'pose') created.pose = await factory.createPose(wasm, options);
        if (key === 'segmenter') created.segmenter = await factory.createSegmenter(wasm, options);
        if (key === 'hands') created.hands = await factory.createHands(wasm, options);
      }
    }
  } catch (error) {
    closeVisionTasks(created);
    throw error;
  }

  for (const key of Object.keys(TASK_NEEDS) as VisionTaskKey[]) {
    if (options.needs.has(TASK_NEEDS[key])) {
      Object.assign(next, { [key]: current[key] ?? created[key] });
    } else if (current[key]) {
      closeVisionTasks({ [key]: current[key] });
    }
  }
  return next;
}

export async function createVisionTasks(options: VisionInitOptions): Promise<VisionTasks> {
  return reconcileVisionTasks({}, options);
}

const toLandmarks = (items: Array<{ x: number; y: number; z?: number; visibility?: number }> | undefined) =>
  items?.map((item) => ({ x: item.x, y: item.y, z: item.z, visibility: item.visibility }));

export function snapshotFromResults(
  timestamp: number,
  face: FaceLandmarkerResult | undefined,
  pose: PoseLandmarkerResult | undefined,
  segmentation: ImageSegmenterResult | undefined,
  hands?: HandLandmarkerResult,
): VisionSnapshot {
  const mask = segmentation?.categoryMask;
  try {
    const maskData = mask?.getAsUint8Array();
    const maskWidth = mask?.width;
    const maskHeight = mask?.height;
    return {
      timestamp,
      faceLandmarks: toLandmarks(face?.faceLandmarks[0]),
      faceMatrix: face?.facialTransformationMatrixes[0]?.data,
      poseLandmarks: toLandmarks(pose?.landmarks[0]),
      handLandmarks: hands?.landmarks.map((landmarks) => toLandmarks(landmarks) ?? []),
      handedness: hands?.handedness.map((entries) => entries[0]?.categoryName === 'Left' ? 'Left' : 'Right'),
      segmentation: maskWidth && maskHeight && maskData
        ? { width: maskWidth, height: maskHeight, data: new Uint8Array(maskData) }
        : undefined,
    };
  } finally {
    mask?.close();
  }
}

export function closeVisionTasks(tasks: VisionTasks): void {
  for (const task of [tasks.face, tasks.pose, tasks.segmenter, tasks.hands]) {
    try {
      task?.close();
    } catch {
      // Cleanup is best-effort: one broken graph must not strand the others.
    }
  }
}
