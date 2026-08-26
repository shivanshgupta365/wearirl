'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus =
  | 'idle'
  | 'unsupported'
  | 'insecure'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'error';

export interface CameraState {
  status: CameraStatus;
  stream: MediaStream | null;
  error: string | null;
}

const CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: 'user',
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30 },
  },
};

/**
 * PRD §19: "Camera starts only after explicit user permission."
 *
 * `start()` MUST be called from a user gesture — iOS Safari rejects
 * getUserMedia otherwise, and that failure is silent enough to waste an
 * afternoon.
 */
export function useCamera() {
  const [state, setState] = useState<CameraState>({
    status: 'idle',
    stream: null,
    error: null,
  });
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef<Promise<void> | null>(null);
  const requestGenerationRef = useRef(0);
  const mountedRef = useRef(true);

  const stop = useCallback(() => {
    requestGenerationRef.current += 1;
    requestRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (mountedRef.current) setState({ status: 'idle', stream: null, error: null });
  }, []);

  const start = useCallback(async () => {
    if (streamRef.current) return;
    if (requestRef.current) return requestRef.current;

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setState({
        status: 'insecure',
        stream: null,
        error: 'Camera access requires HTTPS (or localhost).',
      });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setState({
        status: 'unsupported',
        stream: null,
        error: 'This browser does not expose a camera API.',
      });
      return;
    }

    setState({ status: 'requesting', stream: null, error: null });
    const generation = ++requestGenerationRef.current;
    const request = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
        // stop(), unmount, or a newer request may win while permission UI is
        // open. Never let the late stream switch the camera back on.
        if (!mountedRef.current || generation !== requestGenerationRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        for (const track of stream.getVideoTracks()) {
          track.addEventListener('ended', () => {
            if (streamRef.current !== stream) return;
            streamRef.current = null;
            if (mountedRef.current) setState({ status: 'idle', stream: null, error: null });
          }, { once: true });
        }
        setState({ status: 'granted', stream, error: null });
      } catch (err) {
        if (!mountedRef.current || generation !== requestGenerationRef.current) return;
        const e = err as DOMException;
        const denied = e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError';
        setState({
          status: denied ? 'denied' : 'error',
          stream: null,
          error: denied
            ? 'Camera permission was blocked.'
            : (e?.message ?? 'Could not start the camera.'),
        });
      } finally {
        if (generation === requestGenerationRef.current) requestRef.current = null;
      }
    })();
    requestRef.current = request;
    return request;
  }, []);

  // Release the device on unmount — a live camera light after navigating
  // away reads as spyware, whatever the privacy copy says.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestGenerationRef.current += 1;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  return { ...state, start, stop };
}
