import type { Brand } from '@prisma/client';
import { getPrisma } from '@/lib/db/prisma';
import { normalizedHostname } from '@/lib/server/remote-fetch';

interface KnownBrand {
  slug: string;
  name: string;
  aliases: string[];
  domains: string[];
}

export const KNOWN_BRANDS: KnownBrand[] = [
  { slug: 'zara', name: 'Zara', aliases: ['zara', 'ज़ारा', 'ಜಾರಾ'], domains: ['zara.com'] },
  { slug: 'nike', name: 'Nike', aliases: ['nike', 'नाइकी', 'ನೈಕಿ'], domains: ['nike.com'] },
  { slug: 'lifestyle', name: 'Lifestyle', aliases: ['lifestyle', 'lifestyle stores', 'लाइफस्टाइल', 'ಲೈಫ್ ಸ್ಟೈಲ್'], domains: ['lifestylestores.com'] },
  { slug: 'hm', name: 'H&M', aliases: ['h&m', 'h and m', 'एच एंड एम'], domains: ['hm.com'] },
  { slug: 'adidas', name: 'Adidas', aliases: ['adidas', 'एडिडास', 'ಅಡಿಡಾಸ್'], domains: ['adidas.co.in', 'adidas.com'] },
  { slug: 'wearirl-demo', name: 'WearIRL demo', aliases: ['wearirl demo'], domains: [] },
];

export function normalizeBrand(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('en-IN').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

export function knownBrand(input: { brand?: string; sourceDomain?: string }): KnownBrand | null {
  const domain = normalizedHostname(input.sourceDomain || '');
  const byDomain = KNOWN_BRANDS.find((brand) => brand.domains.some((entry) => domain === entry || domain.endsWith(`.${entry}`)));
  if (byDomain) return byDomain;
  const candidate = normalizeBrand(input.brand || '');
  return KNOWN_BRANDS.find((brand) => brand.aliases.some((alias) => normalizeBrand(alias) === candidate)) ?? null;
}

export async function resolveKnownBrand(input: { brand?: string; sourceDomain?: string }): Promise<Brand | KnownBrand | null> {
  const known = knownBrand(input);
  if (!known) return null;
  const prisma = getPrisma();
  if (!prisma) return known;
  return prisma.brand.upsert({
    where: { slug: known.slug },
    update: { name: known.name, domains: known.domains, status: 'ACTIVE' },
    create: { slug: known.slug, name: known.name, domains: known.domains, status: 'ACTIVE', aliases: { create: known.aliases.map((alias) => ({ value: alias, normalized: normalizeBrand(alias) })) } },
  });
}
