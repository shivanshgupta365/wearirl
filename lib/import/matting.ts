import 'server-only';

import { createFalClient } from '@fal-ai/client';
import { fetchPublicResource } from '@/lib/server/remote-fetch';

export interface MattingResult {
  bytes: Uint8Array;
  contentType: 'image/png';
  provider: string;
}

export interface MattingProvider {
  readonly name: string;
  removeBackground(input: { imageUrl: string; imageBytes: Uint8Array; contentType: string }): Promise<MattingResult>;
}

class FalBirefnetProvider implements MattingProvider {
  readonly name = 'fal-birefnet-v2';
  private client = createFalClient({ credentials: process.env.FAL_KEY });

  async removeBackground(input: { imageUrl: string }): Promise<MattingResult> {
    const result = await this.client.subscribe('fal-ai/birefnet/v2', {
      input: { image_url: input.imageUrl, model: 'General Use (Light)', operating_resolution: '1024x1024', output_format: 'png', refine_foreground: true, sync_mode: true },
      timeout: 30_000,
      startTimeout: 10,
    });
    const outputUrl = result.data.image.url;
    const output = await fetchPublicResource(outputUrl, { maxBytes: 8_000_000, allowedTypes: /^image\/png$/ });
    return { bytes: output.bytes, contentType: 'image/png', provider: this.name };
  }
}

export function getMattingProvider(): MattingProvider | null {
  return process.env.FAL_KEY ? new FalBirefnetProvider() : null;
}
