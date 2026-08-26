import { ItemAnalysisSchema, type ItemAnalysis } from '@/lib/ai/schemas';
import type { CatalogItem } from '@/lib/look/types';

function analysis(category: ItemAnalysis['category'], color: string, fit: [number, number]): ItemAnalysis {
  const renderer = category === 'eyewear' ? 'face' : category === 'headwear' ? 'hair' : category === 'nails' ? 'hand' : 'body';
  const anchors = category === 'eyewear'
    ? ['nose_bridge', 'left_eye', 'right_eye']
    : category === 'headwear'
      ? ['forehead', 'face_oval']
      : category === 'nails'
        ? ['finger_tips', 'left_wrist', 'right_wrist']
        : ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];
  return ItemAnalysisSchema.parse({
    category,
    subtype: category === 'eyewear' ? 'frame' : category === 'headwear' ? 'hat' : category === 'nails' ? 'nail-set' : 'garment',
    renderer_mode: renderer,
    anchors,
    occlusion: { arms: renderer === 'body' ? 'foreground' : 'none', hair: category === 'headwear' || category === 'eyewear' ? 'foreground' : 'none' },
    fit: { width_ratio: fit[0], length_ratio: fit[1] },
    layer_order: renderer === 'body' ? ['body', 'front'] : ['front'],
    motion: { smoothing: 0.86 }, dominant_color: color, confidence: 1,
    fallback: 'Owned WearIRL demo cutout with a pre-validated render plan.',
  });
}

const item = (input: Omit<CatalogItem, 'assetSha256' | 'importStatus'> & { sha: string }): CatalogItem & { assetSha256: string } => ({
  ...input,
  assetSha256: input.sha.repeat(64).slice(0, 64),
  importStatus: 'ready',
});

export const DEMO_CATALOG: Array<CatalogItem & { assetSha256: string }> = [
  item({ itemId: 'demo-sun', title: 'Cobalt vector frames', category: 'eyewear', slot: 'eyes', assetUrl: '/demo/ai/cobalt-eyewear.png', sha: '1', analysis: analysis('eyewear', '#2446d8', [1.12, 0.48]) }),
  item({ itemId: 'demo-round', title: 'Amber orbit', category: 'eyewear', slot: 'eyes', assetUrl: '/demo/ai/amber-eyewear.png', sha: '2', analysis: analysis('eyewear', '#b8671d', [1.08, 0.48]) }),
  item({ itemId: 'demo-clear', title: 'Crystal line', category: 'eyewear', slot: 'eyes', assetUrl: '/demo/ai/crystal-eyewear.png', sha: '3', analysis: analysis('eyewear', '#d9eef7', [1.08, 0.48]) }),
  item({ itemId: 'demo-cap', title: 'Cobalt movement cap', category: 'headwear', slot: 'head', assetUrl: '/demo/ai/cobalt-cap.png', sha: '4', analysis: analysis('headwear', '#2b4dff', [1, 1]) }),
  item({ itemId: 'demo-beanie', title: 'Ink beanie', category: 'headwear', slot: 'head', assetUrl: '/demo/ai/ink-beanie.png', sha: '5', analysis: analysis('headwear', '#161617', [0.92, 1.05]) }),
  item({ itemId: 'demo-bucket', title: 'Bone bucket', category: 'headwear', slot: 'head', assetUrl: '/demo/ai/bone-bucket.png', sha: '6', analysis: analysis('headwear', '#e9e2d7', [1.08, 1]) }),
  item({ itemId: 'demo-jacket-blue', title: 'Cobalt work jacket', category: 'jacket', slot: 'torso', assetUrl: '/demo/ai/cobalt-jacket.png', sha: '7', analysis: analysis('jacket', '#2446d8', [1, 1]) }),
  item({ itemId: 'demo-bomber', title: 'Night bomber', category: 'jacket', slot: 'torso', assetUrl: '/demo/ai/night-bomber.png', sha: '8', analysis: analysis('jacket', '#171719', [1.04, 0.92]) }),
  item({ itemId: 'demo-overshirt', title: 'Sand overshirt', category: 'top', slot: 'torso', assetUrl: '/demo/ai/sand-overshirt.png', sha: '9', analysis: analysis('top', '#b69b75', [0.98, 1.04]) }),
  item({ itemId: 'demo-nails-blue', title: 'Cobalt chrome tips', category: 'nails', slot: 'hands', assetUrl: '/demo/ai/cobalt-nails.png', sha: 'a', analysis: analysis('nails', '#2b4dff', [1, 1]) }),
  item({ itemId: 'demo-nails-chrome', title: 'Chrome tips', category: 'nails', slot: 'hands', assetUrl: '/demo/ai/chrome-nails.png', sha: 'b', analysis: analysis('nails', '#d8dde8', [1, 1]) }),
  item({ itemId: 'demo-nails-ink', title: 'Ink tips', category: 'nails', slot: 'hands', assetUrl: '/demo/ai/ink-nails.png', sha: 'c', analysis: analysis('nails', '#111110', [1, 1]) }),
];
