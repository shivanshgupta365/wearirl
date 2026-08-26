import { z } from 'zod';

export const motionTryOnItemSchema = z.object({
  itemId: z.string().min(1).max(120),
  title: z.string().trim().min(1).max(160),
  category: z.enum(['eyewear', 'top', 'dress', 'jacket', 'headwear', 'nails']),
  subtype: z.string().trim().max(60).optional(),
  dominantColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  brand: z.string().trim().max(80).optional(),
}).strict();

export const motionInstructionRequestSchema = z.object({
  items: z.array(motionTryOnItemSchema).min(1).max(4),
}).strict();

export const motionInstructionResultSchema = z.object({
  instruction: z.string().trim().min(12).max(360),
  degraded: z.boolean(),
}).strict();

export type MotionTryOnItem = z.infer<typeof motionTryOnItemSchema>;
export type MotionInstructionResult = z.infer<typeof motionInstructionResultSchema>;
export type MotionConsentMode = 'natural' | 'private';

function itemPhrase(item: MotionTryOnItem): string {
  const brand = item.brand ? `${item.brand} ` : '';
  const subtype = item.subtype && !item.title.toLowerCase().includes(item.subtype.toLowerCase())
    ? ` ${item.subtype}`
    : '';
  return `${brand}${item.title}${subtype}`.trim();
}

export function fallbackMotionInstruction(items: MotionTryOnItem[]): string {
  const clothing = items.filter((item) => ['top', 'dress', 'jacket'].includes(item.category));
  const accessories = items.filter((item) => !clothing.includes(item));
  const clauses: string[] = [];
  if (clothing.length) clauses.push(`Substitute the current outfit with ${clothing.map(itemPhrase).join(' and ')}`);
  for (const item of accessories) clauses.push(`add ${itemPhrase(item)}`);
  return `${clauses.join(', ')}. Preserve the person's identity, body shape, hands, pose, movement, lighting, and background.`.slice(0, 360);
}
