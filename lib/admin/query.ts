import { z } from 'zod';

export const analyticsQuerySpecSchema = z.object({
  metric: z.enum(['qualified_score', 'events', 'distinct_sessions', 'shop_clicks', 'mentions']),
  groupBy: z.enum(['brand', 'action', 'channel', 'language']),
  days: z.number().int().min(1).max(90),
  limit: z.number().int().min(1).max(20),
  direction: z.enum(['desc', 'asc']),
}).strict();

export type AnalyticsQuerySpec = z.infer<typeof analyticsQuerySpecSchema>;

export function heuristicAnalyticsSpec(question: string): AnalyticsQuerySpec {
  const text = question.toLowerCase();
  return {
    metric: /shop|click|buy/.test(text) ? 'shop_clicks' : /mention|pronounc|said/.test(text) ? 'mentions' : /session|people|user/.test(text) ? 'distinct_sessions' : /event|action/.test(text) ? 'events' : 'qualified_score',
    groupBy: /channel|voice|gesture|extension/.test(text) ? 'channel' : /language|hindi|kannada|english/.test(text) ? 'language' : /action/.test(text) ? 'action' : 'brand',
    days: /today|24 hour/.test(text) ? 1 : /week|7 day/.test(text) ? 7 : /90 day|quarter/.test(text) ? 90 : 30,
    limit: 10,
    direction: /lowest|bottom|least/.test(text) ? 'asc' : 'desc',
  };
}
