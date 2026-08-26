import { notFound } from 'next/navigation';
import { Stage } from '@/components/mirror/Stage';
import { DEBUG_ENABLED } from '@/lib/flags';

export const metadata = {
  title: 'wearIRL — Debug',
  robots: { index: false, follow: false },
};

/**
 * Same stage, instrumented. 404s in production unless
 * NEXT_PUBLIC_ENABLE_DEBUG=1, so a judge who guesses the URL sees nothing
 * (PRD §20: "status/debug page not visible in consumer nav").
 */
export default function DebugPage() {
  if (!DEBUG_ENABLED) notFound();
  return <Stage debug />;
}
