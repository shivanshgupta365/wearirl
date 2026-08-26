'use client';

import Link from 'next/link';
import type { CameraStatus } from '@/lib/mirror/useCamera';
import type { MotionConsentMode } from '@/lib/tryon/contracts';

interface Props {
  status: CameraStatus;
  error: string | null;
  onStart: (mode: MotionConsentMode) => void;
}

const BLOCKED: CameraStatus[] = ['denied', 'error', 'unsupported', 'insecure'];

/**
 * PRD §19: camera starts only after an explicit in-app consent step — not
 * just the browser chip. The button is also what makes getUserMedia legal
 * on iOS, which requires a user gesture.
 */
export function ConsentGate({ status, error, onStart }: Props) {
  const blocked = BLOCKED.includes(status);
  const busy = status === 'requesting';

  return (
    <div className="flex min-h-dvh items-center justify-center px-6">
      <div className="w-full max-w-md">
        <p className="text-sm tracking-[0.18em] text-ink-muted uppercase">
          wearIRL
        </p>
        <h1 className="mt-4 text-3xl font-medium tracking-tight">
          {blocked ? 'Camera unavailable' : 'Open the fitting room'}
        </h1>

        {blocked ? (
          <div className="mt-4 space-y-4 text-ink-muted">
            <p>{error}</p>
            <p className="text-sm">
              {status === 'denied'
                ? 'Re-enable camera access for this site in your browser’s address bar, then try again.'
                : status === 'insecure'
                  ? 'Open this page over HTTPS or on localhost.'
                  : 'Try a recent version of Chrome, Edge, or Safari.'}
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-3 text-sm leading-6 text-ink-muted">
            <p><strong className="font-medium text-ink">Natural motion</strong> streams the live camera to Decart only for this session so clothing can move with you. wearIRL does not store the stream.</p>
            <p><strong className="font-medium text-ink">Private camera</strong> keeps frames on this device, but intentionally disables visual try-on instead of showing low-quality sticker overlays.</p>
            <p>Nothing is saved unless you explicitly tap capture.</p>
          </div>
        )}

        <button
          type="button"
          onClick={() => onStart('natural')}
          disabled={busy}
          className="mt-8 w-full rounded-full bg-accent px-6 py-3.5 text-base font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
        >
          {busy
            ? 'Waiting for permission…'
            : blocked
              ? 'Try natural motion again'
              : 'Start natural motion'}
        </button>

        {!blocked ? <button
          type="button"
          onClick={() => onStart('private')}
          disabled={busy}
          className="mt-3 w-full border border-line px-6 py-3 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
        >
          Use private camera only
        </button> : null}

        <p className="mt-4 text-xs text-ink-muted">
          Visualisation only — wearIRL does not measure fit or size.
        </p>
        {blocked ? <Link href="/import" className="mt-5 inline-block text-sm font-medium text-accent">Continue without camera →</Link> : null}
      </div>
    </div>
  );
}
