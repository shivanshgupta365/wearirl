import { ItemAnalysisSchema, type ItemAnalysis } from '@/lib/ai/schemas';

const colorFromText = (text: string): string => {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `#${(hash >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
};

export function heuristicFallback(hint = ''): ItemAnalysis {
  const text = hint.toLowerCase();
  const isEyewear = /glass|spectacle|sunglass|eyewear|shades/.test(text);
  const isHeadwear = /hat|cap|beanie|headwear|helmet/.test(text);
  const isNails = /nail|manicure|press[ -]?on|polish/.test(text);
  const isBody = /shirt|top|jacket|dress|hoodie|coat|blazer|sweater/.test(text);

  const analysis: ItemAnalysis = isEyewear
    ? {
        category: 'eyewear',
        subtype: 'accessory',
        renderer_mode: 'face',
        anchors: ['nose_bridge', 'left_eye', 'right_eye'],
        occlusion: { arms: 'none', hair: 'foreground' },
        fit: { width_ratio: 1, length_ratio: 0.45 },
        layer_order: ['front'],
        motion: { smoothing: 0.9 },
        dominant_color: colorFromText(text || 'eyewear'),
        confidence: 0.58,
        fallback: 'Use a face-anchored accessory renderer with conservative sizing.',
      }
    : isHeadwear
      ? {
          category: 'headwear',
          subtype: 'headwear',
          renderer_mode: 'hair',
          anchors: ['forehead', 'face_oval'],
          occlusion: { arms: 'none', hair: 'foreground' },
          fit: { width_ratio: 1.1, length_ratio: 0.5 },
          layer_order: ['front'],
          motion: { smoothing: 0.82 },
          dominant_color: colorFromText(text || 'headwear'),
          confidence: 0.46,
          fallback: 'Keep the item as headwear and avoid claiming exact fit.',
        }
      : isNails
        ? {
            category: 'nails',
            subtype: 'nail-set',
            renderer_mode: 'hand',
            anchors: ['finger_tips', 'left_wrist', 'right_wrist'],
            occlusion: { arms: 'none', hair: 'none' },
            fit: { width_ratio: 1, length_ratio: 1 },
            layer_order: ['front'],
            motion: { smoothing: 0.84 },
            dominant_color: colorFromText(text || 'nails'),
            confidence: 0.52,
            fallback: 'Use finger-tip anchors and keep the set out of live mode when hand geometry is uncertain.',
          }
        : {
          category: isBody ? 'top' : 'other',
          subtype: isBody ? 'apparel' : 'product',
          renderer_mode: isBody ? 'body' : 'hd',
          anchors: isBody ? ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'] : ['neck'],
          occlusion: { arms: isBody ? 'foreground' : 'none', hair: 'foreground' },
          fit: { width_ratio: 1, length_ratio: 1 },
          layer_order: isBody ? ['body', 'front'] : ['front'],
          motion: { smoothing: 0.72 },
          dominant_color: colorFromText(text || 'product'),
          confidence: 0.32,
          fallback: 'Use a still-image fallback because the live category is uncertain.',
        };

  return ItemAnalysisSchema.parse(analysis);
}

export function clampAnalysis(value: ItemAnalysis): ItemAnalysis {
  return ItemAnalysisSchema.parse({
    ...value,
    fit: {
      width_ratio: Math.min(3, Math.max(0.3, value.fit.width_ratio)),
      length_ratio: Math.min(3, Math.max(0.3, value.fit.length_ratio)),
    },
    motion: { smoothing: Math.min(1, Math.max(0, value.motion.smoothing)) },
    confidence: Math.min(1, Math.max(0, value.confidence)),
  });
}
