'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, Play, RotateCw, Smartphone, Square, X } from 'lucide-react';

interface FoldState {
  id: string;
  label: string;
}

interface EmulatorItem {
  name: string;
  running: boolean;
  serial: string | null;
  isFoldable: boolean;
  foldStates: FoldState[];
  currentFoldState: string | null;
}

interface ScrcpyStatus {
  installed: boolean;
  version: string | null;
  installHint: string;
}

interface EmulatorModalProps {
  open: boolean;
  token: string;
  onClose: () => void;
  onOpenInTab?: (emulator: { serial: string; name: string }) => void;
}

/** Modal displaying installed Android emulators, headless launch/stop controls, scrcpy status, and foldable device states. */
export function EmulatorModal({ open, token, onClose, onOpenInTab }: EmulatorModalProps) {
  const [emulators, setEmulators] = useState<EmulatorItem[]>([]);
  const [scrcpy, setScrcpy] = useState<ScrcpyStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [alignLeft, setAlignLeft] = useState(true);

  const loadEmulators = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/emulators?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load emulators');
      setEmulators(Array.isArray(data.emulators) ? data.emulators : []);
      setScrcpy(data.scrcpy || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load emulators');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!open) return;
    void loadEmulators();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loadEmulators, onClose]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const runAction = async (key: string, endpoint: string, body: Record<string, unknown>, refreshAfter = true) => {
    setBusyKey(key);
    setError('');
    try {
      const res = await fetch(`${endpoint}?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Action failed');
      if (refreshAfter) {
        window.setTimeout(() => void loadEmulators(), 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyKey(null);
    }
  };

  if (!open) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 130,
        background: 'rgba(5, 8, 12, 0.6)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        role="dialog"
        aria-label="Android Emulators"
        style={{
          width: 520,
          maxWidth: '92vw',
          maxHeight: '82vh',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14 }}>
            <Smartphone size={15} color="var(--accent)" /> Android Emulators
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              onClick={() => void loadEmulators()}
              title="Refresh emulators"
              disabled={loading}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1, display: 'flex', padding: 4 }}
            >
              {loading ? <Loader2 size={14} className="spin" /> : <RotateCw size={14} />}
            </button>
            <button
              onClick={onClose}
              title="Close"
              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 4 }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* scrcpy status section */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 6,
            background: 'var(--bg-root)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ fontWeight: 600 }}>scrcpy</div>
            {loading && !scrcpy ? (
              <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Loader2 size={11} className="spin" /> Checking...
              </span>
            ) : scrcpy ? (
              <span
                style={{
                  fontSize: 11,
                  padding: '1px 7px',
                  borderRadius: 999,
                  background: scrcpy.installed ? 'rgba(63, 185, 80, 0.16)' : 'rgba(248, 81, 73, 0.16)',
                  color: scrcpy.installed ? 'var(--accent)' : 'var(--danger)',
                }}
              >
                {scrcpy.installed ? `Installed (${scrcpy.version})` : 'Not installed'}
              </span>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Checking...</span>
            )}
          </div>
          {scrcpy && !scrcpy.installed && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: 'var(--text-muted)' }}>
              <span>
                Install scrcpy to mirror headless emulators: <code style={{ color: 'var(--text-primary)' }}>{scrcpy.installHint}</code>
              </span>
              <button
                onClick={() => void copyText('scrcpy-hint', scrcpy.installHint)}
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  borderRadius: 4,
                  padding: '3px 8px',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  flexShrink: 0,
                }}
              >
                {copiedKey === 'scrcpy-hint' ? <Check size={12} /> : <Copy size={12} />}
                {copiedKey === 'scrcpy-hint' ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
          {scrcpy?.installed && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', cursor: 'pointer', fontSize: 11.5 }}>
              <input type="checkbox" checked={alignLeft} onChange={(e) => setAlignLeft(e.target.checked)} />
              Align scrcpy window to the left when opening
            </label>
          )}
        </div>

        {error && (
          <div style={{ fontSize: 12, color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>{error}</span>
            <button
              onClick={() => void loadEmulators()}
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)', borderRadius: 4, padding: '2px 8px', fontSize: 11, cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        )}

        {loading && emulators.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }} aria-busy="true" aria-label="Loading emulators">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                style={{
                  height: 54,
                  borderRadius: 6,
                  background: 'var(--bg-root)',
                  border: '1px solid var(--border)',
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ width: '48%', height: 12, borderRadius: 4, background: 'var(--bg-elevated)' }} />
                <div style={{ width: 96, height: 24, borderRadius: 4, background: 'var(--bg-elevated)' }} />
              </div>
            ))}
          </div>
        ) : emulators.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '12px 0' }}>
            No Android emulators found. Ensure Android SDK &amp; <code>emulator</code> are installed.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto' }}>
            {emulators.map((emu) => (
              <div
                key={emu.name}
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  background: 'var(--bg-root)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span style={{ fontWeight: 600, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {emu.name}
                    </span>
                    <button
                      onClick={() => void copyText(`name-${emu.name}`, emu.name)}
                      title="Copy emulator name"
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2, display: 'flex' }}
                    >
                      {copiedKey === `name-${emu.name}` ? <Check size={12} color="var(--accent)" /> : <Copy size={12} />}
                    </button>
                    {emu.running && emu.serial && (
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: 'rgba(63, 185, 80, 0.14)',
                          color: 'var(--accent)',
                        }}
                      >
                        {emu.serial}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {!emu.running ? (
                      <button
                        disabled={busyKey === `start-${emu.name}`}
                        onClick={() => void runAction(`start-${emu.name}`, '/api/emulators/start', { name: emu.name })}
                        style={{
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border)',
                          color: 'var(--accent)',
                          borderRadius: 4,
                          padding: '4px 8px',
                          fontSize: 11.5,
                          cursor: busyKey === `start-${emu.name}` ? 'not-allowed' : 'pointer',
                          opacity: busyKey === `start-${emu.name}` ? 0.7 : 1,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {busyKey === `start-${emu.name}` ? <Loader2 size={11} className="spin" /> : <Play size={11} />}
                        {busyKey === `start-${emu.name}` ? 'Starting...' : 'Run Headless'}
                      </button>
                    ) : (
                      <>
                        {onOpenInTab && emu.serial && (
                          <button
                            onClick={() => {
                              onOpenInTab({ serial: emu.serial!, name: emu.name });
                              onClose();
                            }}
                            style={{
                              background: 'var(--accent-blue)',
                              border: 'none',
                              color: '#fff',
                              borderRadius: 4,
                              padding: '4px 8px',
                              fontSize: 11.5,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Smartphone size={11} />
                            Open in Tab
                          </button>
                        )}
                        {scrcpy?.installed && emu.serial && (
                          <button
                            disabled={busyKey === `scrcpy-${emu.serial}`}
                            onClick={() =>
                              void runAction(`scrcpy-${emu.serial}`, '/api/emulators/scrcpy', { serial: emu.serial, alignLeft }, false)
                            }
                            style={{
                              background: onOpenInTab ? 'var(--bg-elevated)' : 'var(--accent-blue)',
                              border: onOpenInTab ? '1px solid var(--border)' : 'none',
                              color: onOpenInTab ? 'var(--text-primary)' : '#fff',
                              borderRadius: 4,
                              padding: '4px 8px',
                              fontSize: 11.5,
                              cursor: busyKey === `scrcpy-${emu.serial}` ? 'not-allowed' : 'pointer',
                              opacity: busyKey === `scrcpy-${emu.serial}` ? 0.7 : 1,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {busyKey === `scrcpy-${emu.serial}` ? <Loader2 size={11} className="spin" /> : <ExternalLink size={11} />}
                            {busyKey === `scrcpy-${emu.serial}` ? 'Opening...' : onOpenInTab ? 'scrcpy' : 'Open with scrcpy'}
                          </button>
                        )}
                        {emu.serial && (
                          <button
                            disabled={busyKey === `stop-${emu.serial}`}
                            onClick={() => void runAction(`stop-${emu.serial}`, '/api/emulators/stop', { serial: emu.serial })}
                            style={{
                              background: 'rgba(248, 81, 73, 0.14)',
                              border: '1px solid rgba(248, 81, 73, 0.4)',
                              color: 'var(--danger)',
                              borderRadius: 4,
                              padding: '4px 8px',
                              fontSize: 11.5,
                              cursor: busyKey === `stop-${emu.serial}` ? 'not-allowed' : 'pointer',
                              opacity: busyKey === `stop-${emu.serial}` ? 0.7 : 1,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {busyKey === `stop-${emu.serial}` ? <Loader2 size={10} className="spin" /> : <Square size={10} />}
                            {busyKey === `stop-${emu.serial}` ? 'Stopping...' : 'Stop'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {emu.running && emu.isFoldable && emu.serial && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Fold state:</span>
                    {emu.foldStates.map((st) => {
                      const active = emu.currentFoldState === st.id;
                      return (
                        <button
                          key={st.id}
                          disabled={busyKey === `state-${emu.serial}-${st.id}`}
                          onClick={() =>
                            void runAction(`state-${emu.serial}-${st.id}`, '/api/emulators/device-state', {
                              serial: emu.serial,
                              stateId: st.id,
                            })
                          }
                          style={{
                            background: active ? 'var(--accent)' : 'var(--bg-elevated)',
                            color: active ? '#0d1117' : 'var(--text-primary)',
                            border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                            borderRadius: 4,
                            padding: '2px 7px',
                            fontSize: 11,
                            fontWeight: active ? 600 : 400,
                            cursor: 'pointer',
                          }}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
