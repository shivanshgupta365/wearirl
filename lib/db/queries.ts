import 'server-only';

import type { Prisma } from '@prisma/client';
import type { ItemAnalysis } from '@/lib/ai/schemas';
import { getPrisma } from '@/lib/db/prisma';

export async function getCachedAnalysis(assetSha256: string): Promise<ItemAnalysis | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  try {
    const row = await prisma.itemAnalysisRow.findUnique({ where: { assetSha256 } });
    return row?.analysis as ItemAnalysis | null;
  } catch (error) {
    console.warn('[db] analysis cache read unavailable', error);
    return null;
  }
}

export async function saveAnalysis(input: {
  assetSha256: string;
  analysis: ItemAnalysis;
  model: string;
  inputTokens: number;
  outputTokens: number;
}): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;
  try {
    await prisma.asset.upsert({
      where: { sha256: input.assetSha256 },
      update: {},
      create: { sha256: input.assetSha256 },
    });
    await prisma.itemAnalysisRow.upsert({
      where: { assetSha256: input.assetSha256 },
      update: {
        analysis: input.analysis,
        model: input.model,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
      },
      create: {
        assetSha256: input.assetSha256,
        analysis: input.analysis,
        model: input.model,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
      },
    });
  } catch (error) {
    console.warn('[db] analysis cache write unavailable', error);
  }
}

export async function recordEvent(input: {
  sessionId: string;
  name: string;
  props?: Record<string, unknown>;
  merchantId?: string;
}): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;
  try {
    const props = input.props
      ? (JSON.parse(JSON.stringify(input.props)) as Prisma.InputJsonValue)
      : undefined;
    if (input.merchantId) {
      await prisma.event.create({
        data: {
          sessionId: input.sessionId,
          name: input.name,
          props,
          merchantId: input.merchantId,
        },
      });
    } else {
      await prisma.event.create({
        data: { sessionId: input.sessionId, name: input.name, props },
      });
    }
  } catch (error) {
    console.warn('[db] event write unavailable', error);
  }
}
