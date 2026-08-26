import { z } from 'zod';
export { lookMutationSchema, type LookMutation } from '@/lib/look/mutations';

export const poseAnchorSchema = z.enum([
  'nose_bridge',
  'left_eye',
  'right_eye',
  'face_oval',
  'forehead',
  'left_shoulder',
  'right_shoulder',
  'left_elbow',
  'right_elbow',
  'left_hip',
  'right_hip',
  'left_knee',
  'right_knee',
  'neck',
  'left_ear',
  'right_ear',
  'left_wrist',
  'right_wrist',
  'finger_tips',
]);

export const itemCategorySchema = z.enum([
  'eyewear',
  'top',
  'dress',
  'jacket',
  'hair',
  'headwear',
  'jewelry',
  'nails',
  'other',
]);

export const rendererModeSchema = z.enum([
  'face',
  'body',
  'hand',
  'hair',
  'hd',
]);

export const ItemAnalysisSchema = z
  .object({
    category: itemCategorySchema,
    subtype: z.string().max(60),
    renderer_mode: rendererModeSchema,
    anchors: z.array(poseAnchorSchema).min(1).max(8),
    occlusion: z.object({
      arms: z.enum(['foreground', 'background', 'none']),
      hair: z.enum(['foreground', 'background', 'none']),
    }),
    fit: z.object({
      width_ratio: z.number().min(0.3).max(3),
      length_ratio: z.number().min(0.3).max(3),
    }),
    layer_order: z.array(z.enum(['rear', 'body', 'front'])).min(1).max(3),
    motion: z.object({ smoothing: z.number().min(0).max(1) }),
    dominant_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    confidence: z.number().min(0).max(1),
    fallback: z.string().max(200),
  })
  .strict();

export type ItemAnalysis = z.infer<typeof ItemAnalysisSchema>;

export const analyzeRequestSchema = z.object({
  assetSha256: z.string().regex(/^[0-9a-f]{64}$/i),
  assetUrl: z.string().url().max(2048),
  hint: z.string().trim().max(500).optional(),
});
