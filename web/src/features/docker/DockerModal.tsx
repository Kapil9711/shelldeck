'use client';

import { useEffect, useState } from 'react';
import { Box, X } from 'lucide-react';

interface ContainerItem {
  id: string;
  name: string;
  image: string;
  status: string;
}

interface DockerModalProps {
  open: boolean;
  token: string;
  onClose: () => void;
  onAttach: (container: { id: string; name: string }) => void;
}

export function DockerModal({ open, token, onClose, onAttach }: DockerModalProps) {
  const [containers, setContainers] = useState<ContainerItem[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !token) return;
    setError('');
    fetch(`/api/docker/containers?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        setContainers(d.containers || []);
      })
      .catch(() => setError('Failed to list Docker containers'));
  }, [open, token]);

  if (!open) return null;

  return (
    <div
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
        style={{
          width: 440,
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14 }}>
            <Box size={15} color="var(--accent-blue)" /> Docker Quick-Attach
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>

        {error && <div style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</div>}

        {containers.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '10px 0' }}>
            No running Docker containers found.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
            {containers.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: 'var(--bg-root)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {c.image} · {c.status}
                  </div>
                </div>
                <button
                  onClick={() => {
                    onAttach({ id: c.id, name: c.name });
                    onClose();
                  }}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'var(--accent)',
                    color: '#0b0f14',
                    fontWeight: 600,
                    fontSize: 11.5,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Attach
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
