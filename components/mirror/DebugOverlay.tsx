'use client';

import type { EngineStats } from '@/lib/mirror/useMirrorEngine';

/**
 * PRD §12: "Model names, landmarks and debug FPS belong behind a developer
 * toggle." Never rendered in the consumer path — see lib/flags.ts.
 */
export function DebugOverlay({ stats }: { stats: EngineStats }) {
  const rows: Array<[string, string]> = [
    ['fps', stats.fps ? stats.fps.toFixed(1) : '—'],
    ['draw', stats.drawMs ? `${stats.drawMs.toFixed(2)} ms` : '—'],
    ['frames', String(stats.frames)],
    [
      'source',
      stats.videoWidth ? `${stats.videoWidth}×${stats.videoHeight}` : '—',
    ],
    [
      'buffer',
      stats.canvasWidth ? `${stats.canvasWidth}×${stats.canvasHeight}` : '—',
    ],
    ['vision', stats.visionReady ? (stats.faceDetected ? 'face locked' : 'ready') : 'loading'],
  ];

  const healthy = stats.fps >= 24;

  return (
    <div className="pointer-events-none absolute top-4 left-4 z-10 rounded-lg bg-black/65 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-white/85 backdrop-blur-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-3">
          <span className="w-14 text-white/45">{k}</span>
          <span className={k === 'fps' && !healthy ? 'text-amber-400' : ''}>
            {v}
          </span>
        </div>
      ))}
      {stats.renderer ? (
        <div className="mt-1.5 max-w-56 border-t border-white/15 pt-1.5 text-[10px] break-words text-white/45">
          {stats.renderer}
        </div>
      ) : null}
      {stats.visionError ? (
        <div className="mt-1.5 max-w-56 border-t border-amber-300/20 pt-1.5 text-[10px] text-amber-300">
          {stats.visionError}
        </div>
      ) : null}
    </div>
  );
}
