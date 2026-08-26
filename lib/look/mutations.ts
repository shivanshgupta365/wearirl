import { z } from 'zod';
import { slotIdSchema } from '@/lib/look/slots';

export const lookMutationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('stack_item'), slot: slotIdSchema, itemId: z.string().min(1).max(200) }),
  z.object({ op: z.literal('remove_item'), slot: slotIdSchema, itemId: z.string().min(1).max(200) }),
  z.object({ op: z.literal('activate_item'), slot: slotIdSchema, itemId: z.string().min(1).max(200) }),
  z.object({ op: z.literal('cycle_slot'), slot: slotIdSchema, direction: z.enum(['next', 'previous']) }),
  z.object({ op: z.literal('focus_slot'), slot: slotIdSchema }),
  z.object({ op: z.literal('clear_slot'), slot: slotIdSchema }),
  z.object({
    op: z.literal('adjust'),
    slot: slotIdSchema,
    field: z.enum(['width_ratio', 'length_ratio', 'smoothing', 'offset_y']),
    value: z.number().finite(),
  }),
  z.object({ op: z.literal('no_op'), reason: z.string().max(160) }),
]);

export type LookMutation = z.infer<typeof lookMutationSchema>;
