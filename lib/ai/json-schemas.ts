import type { Tool } from '@anthropic-ai/sdk/resources/messages';

export const itemAnalysisJsonSchema: Tool.InputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'category',
    'subtype',
    'renderer_mode',
    'anchors',
    'occlusion',
    'fit',
    'layer_order',
    'motion',
    'dominant_color',
    'confidence',
    'fallback',
  ],
  properties: {
    category: { type: 'string', enum: ['eyewear', 'top', 'dress', 'jacket', 'hair', 'headwear', 'jewelry', 'nails', 'other'] },
    subtype: { type: 'string', maxLength: 60 },
    renderer_mode: { type: 'string', enum: ['face', 'body', 'hand', 'hair', 'hd'] },
    anchors: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'string', enum: ['nose_bridge', 'left_eye', 'right_eye', 'face_oval', 'forehead', 'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'neck', 'left_ear', 'right_ear', 'left_wrist', 'right_wrist', 'finger_tips'] } },
    occlusion: {
      type: 'object',
      additionalProperties: false,
      required: ['arms', 'hair'],
      properties: {
        arms: { type: 'string', enum: ['foreground', 'background', 'none'] },
        hair: { type: 'string', enum: ['foreground', 'background', 'none'] },
      },
    },
    fit: {
      type: 'object',
      additionalProperties: false,
      required: ['width_ratio', 'length_ratio'],
      properties: {
        width_ratio: { type: 'number', minimum: 0.3, maximum: 3 },
        length_ratio: { type: 'number', minimum: 0.3, maximum: 3 },
      },
    },
    layer_order: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', enum: ['rear', 'body', 'front'] } },
    motion: {
      type: 'object',
      additionalProperties: false,
      required: ['smoothing'],
      properties: { smoothing: { type: 'number', minimum: 0, maximum: 1 } },
    },
    dominant_color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    fallback: { type: 'string', maxLength: 200 },
  },
};

export const agentTurnResultJsonSchema: Tool.InputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['actions', 'intentSignals', 'reply'],
  properties: {
    actions: {
      type: 'array',
      maxItems: 6,
      items: {
        oneOf: [
          {
            type: 'object', additionalProperties: false, required: ['type', 'target', 'query'],
            properties: { type: { const: 'open_search' }, target: { type: 'string', enum: ['google', 'pinterest', 'zara', 'nike', 'lifestyle', 'web'] }, query: { type: 'string', maxLength: 240 } },
          },
          { type: 'object', additionalProperties: false, required: ['type'], properties: { type: { const: 'open_mirror' } } },
          {
            type: 'object', additionalProperties: false, required: ['type', 'mutation'],
            properties: {
              type: { const: 'mutate_look' },
              mutation: {
                oneOf: [
                  ...['stack_item', 'remove_item', 'activate_item'].map((op) => ({ type: 'object', additionalProperties: false, required: ['op', 'slot', 'itemId'], properties: { op: { const: op }, slot: { type: 'string', enum: ['eyes', 'head', 'torso', 'hands'] }, itemId: { type: 'string', maxLength: 200 } } })),
                  { type: 'object', additionalProperties: false, required: ['op', 'slot', 'direction'], properties: { op: { const: 'cycle_slot' }, slot: { type: 'string', enum: ['eyes', 'head', 'torso', 'hands'] }, direction: { type: 'string', enum: ['next', 'previous'] } } },
                  { type: 'object', additionalProperties: false, required: ['op', 'slot'], properties: { op: { type: 'string', enum: ['focus_slot', 'clear_slot'] }, slot: { type: 'string', enum: ['eyes', 'head', 'torso', 'hands'] } } },
                  { type: 'object', additionalProperties: false, required: ['op', 'slot', 'field', 'value'], properties: { op: { const: 'adjust' }, slot: { type: 'string', enum: ['eyes', 'head', 'torso', 'hands'] }, field: { type: 'string', enum: ['width_ratio', 'length_ratio', 'smoothing', 'offset_y'] }, value: { type: 'number' } } },
                  { type: 'object', additionalProperties: false, required: ['op', 'reason'], properties: { op: { const: 'no_op' }, reason: { type: 'string', maxLength: 160 } } },
                ],
              },
            },
          },
          { type: 'object', additionalProperties: false, required: ['type'], properties: { type: { type: 'string', enum: ['capture', 'share'] } } },
          { type: 'object', additionalProperties: false, required: ['type', 'itemId'], properties: { type: { const: 'open_shop' }, itemId: { type: 'string', maxLength: 200 } } },
          { type: 'object', additionalProperties: false, required: ['type', 'reason'], properties: { type: { const: 'no_op' }, reason: { type: 'string', maxLength: 160 } } },
        ],
      },
    },
    intentSignals: {
      type: 'array', maxItems: 8,
      items: {
        type: 'object', additionalProperties: false, required: ['brand', 'action', 'confidence'],
        properties: {
          brand: { type: 'string', maxLength: 100 },
          action: { type: 'string', enum: ['mention', 'search', 'import', 'stack', 'try_on', 'save', 'share', 'shop_click'] },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          productId: { type: 'string', maxLength: 200 },
          category: { type: 'string', maxLength: 60 },
          sourceDomain: { type: 'string', maxLength: 255 },
        },
      },
    },
    reply: {
      type: 'object', additionalProperties: false, required: ['text', 'locale', 'speak'],
      properties: {
        text: { type: 'string', maxLength: 240 },
        locale: { type: 'string', enum: ['en-IN', 'hi-IN', 'kn-IN'] },
        speak: { type: 'boolean' },
      },
    },
  },
} as Tool.InputSchema;
