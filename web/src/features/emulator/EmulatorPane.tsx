'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Circle, Loader2, Pause, Play, RotateCw, Smartphone, Square } from 'lucide-react';

interface EmulatorPaneProps {
  token: string;
  serial: string;
  name?: string;
}

const POLL_INTERVAL_MS = 220;

/** Maps client pointer coordinates on the rendered image to device natural pixel coordinates. */
function mapPointerToDevice(
  img: HTMLImageElement,
  clientX: number,
  clientY: number
): { x: number; y: number } | null {
  const rect = img.getBoundingClientRect();
  if (!rect.width || !rect.height || !img.naturalWidth || !img.naturalHeight) return null;
  const x = Math.round(((clientX - rect.left) / rect.width) * img.naturalWidth);
  const y = Math.round(((clientY - rect.top) / rect.height) * img.naturalHeight);
  return {
    x: Math.min(Math.max(x, 0), img.naturalWidth),
    y: Math.min(Math.max(y, 0), img.naturalHeight),
  };
}

/** Interactive Android emulator tab powered by ADB screencap streaming and input forwarding. */
export function EmulatorPane({ token, serial, name }: EmulatorPaneProps) {
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [sending, setSending] = useState(false);

  const imgRef = useRef<HTMLImageElement>(null);
  const activeUrlRef = useRef<string | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const inFlightRef = useRef(false);

  const setNextFrameUrl = useCallback((nextUrl: string) => {
    const prev = activeUrlRef.current;
    activeUrlRef.current = nextUrl;
    setFrameUrl(nextUrl);
    if (prev) URL.revokeObjectURL(prev);
  }, []);

  const fetchFrame = useCallback(async () => {
    if (!token || !serial || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await fetch(
        `/api/emulators/screen?token=${encodeURIComponent(token)}&serial=${encodeURIComponent(serial)}&t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to capture emulator screen');
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setNextFrameUrl(nextUrl);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture emulator screen');
    } finally {
      setLoading(false);
      inFlightRef.current = false;
    }
  }, [token, serial, setNextFrameUrl]);

  useEffect(() => {
    setLoading(true);
    setError('');
    void fetchFrame();
    if (paused || !serial || !token) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchFrame();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchFrame, paused, serial, token]);

  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  const sendInput = useCallback(
    async (action: Record<string, unknown>) => {
      if (!token || !serial) return;
      setSending(true);
      try {
        const res = await fetch(`/api/emulators/input?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ serial, action }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Input failed');
        }
        window.setTimeout(() => void fetchFrame(), 120);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Input failed');
      } finally {
        setSending(false);
      }
    },
    [token, serial, fetchFrame]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    const img = imgRef.current;
    if (!img) return;
    const pt = mapPointerToDevice(img, e.clientX, e.clientY);
    if (!pt) return;
    pointerDownRef.current = { ...pt, at: Date.now() };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
    const img = imgRef.current;
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!img || !start) return;
    const end = mapPointerToDevice(img, e.clientX, e.clientY);
    if (!end) return;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 18) {
      void sendInput({ type: 'tap', x: end.x, y: end.y });
    } else {
      const durationMs = Math.min(Math.max(Date.now() - start.at, 100), 1200);
      void sendInput({ type: 'swipe', x1: start.x, y1: start.y, x2: end.x, y2: end.y, durationMs });
    }
  };

  if (!serial) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20, color: 'var(--text-muted)', fontSize: 12.5 }}>
        <Smartphone size={24} opacity={0.5} />
        <div>No Android emulator selected.</div>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-root)' }}>
      {/* Top toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '6px 10px',
          borderBottom: '1px solid var(--border)',
          fontSize: 11.5,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: error ? 'var(--danger)' : paused ? 'var(--text-muted)' : 'var(--accent)', flexShrink: 0 }} />
          <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {name || serial}
          </span>
          {sending && <Loader2 size={12} className="spin" color="var(--text-muted)" />}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            onClick={() => setPaused((p) => !p)}
            title={paused ? 'Resume stream' : 'Pause stream'}
            style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text-muted)', cursor: 'pointer', padding: '3px 6px', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}
          >
            {paused ? <Play size={11} /> : <Pause size={11} />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            onClick={() => void fetchFrame()}
            title="Refresh frame"
            style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text-muted)', cursor: 'pointer', padding: 4, display: 'flex' }}
          >
            <RotateCw size={12} />
          </button>
        </div>
      </div>

      {/* Screen viewport */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 10, overflow: 'hidden', position: 'relative' }}>
        {loading && !frameUrl ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-muted)', fontSize: 12 }}>
            <Loader2 size={22} color="var(--accent)" />
            <span>Connecting to {serial}...</span>
          </div>
        ) : error && !frameUrl ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, textAlign: 'center', color: 'var(--danger)', fontSize: 12 }}>
            <span>{error}</span>
            <button
              onClick={() => {
                setLoading(true);
                void fetchFrame();
              }}
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)', borderRadius: 4, padding: '4px 10px', fontSize: 11.5, cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        ) : (
          frameUrl && (
            <img
              ref={imgRef}
              src={frameUrl}
              alt={`${name || serial} screen`}
              draggable={false}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain',
                borderRadius: 6,
                border: '1px solid var(--border)',
                cursor: 'pointer',
                userSelect: 'none',
                touchAction: 'none',
              }}
            />
          )
        )}
      </div>

      {/* Android navigation bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          padding: '6px 12px',
          borderTop: '1px solid var(--border)',
          flexShrink: 0,
        }}
      >
        <button
          onClick={() => void sendInput({ type: 'keyevent', keycode: 4 })}
          title="Back"
          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px 12px', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}
        >
          <ArrowLeft size={14} /> Back
        </button>
        <button
          onClick={() => void sendInput({ type: 'keyevent', keycode: 3 })}
          title="Home"
          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px 12px', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}
        >
          <Circle size={13} /> Home
        </button>
        <button
          onClick={() => void sendInput({ type: 'keyevent', keycode: 187 })}
          title="Recents"
          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px 12px', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}
        >
          <Square size={12} /> Recents
        </button>
      </div>
    </div>
  );
}
