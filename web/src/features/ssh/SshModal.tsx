'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

interface SshModalProps {
  open: boolean;
  token: string;
  onClose: () => void;
  onConnected: (session: { id: string; label: string }) => void;
}

export function SshModal({ open, token, onClose, onConnected }: SshModalProps) {
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [username, setUsername] = useState('ubuntu');
  const [pemPath, setPemPath] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/ssh/connect?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host,
          port: Number(port) || 22,
          username,
          pemPath: pemPath.trim() || undefined,
          password: password || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'SSH connection failed');
      onConnected(data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 10px',
    borderRadius: 6,
    border: '1px solid var(--border)',
    background: 'var(--bg-root)',
    color: 'var(--text-primary)',
    fontSize: 13,
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 12, 0.6)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 50,
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          width: 400,
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: 14, fontWeight: 600 }}>SSH Quick Connect</h3>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            required
            placeholder="Host / IP (e.g. 127.0.0.1)"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            style={{ ...inputStyle, flex: 3 }}
          />
          <input
            placeholder="Port"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>

        <input
          required
          placeholder="Username (e.g. ubuntu, root)"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          style={inputStyle}
        />

        <input
          placeholder="Path to .pem key (e.g. ~/.ssh/my-key.pem)"
          value={pemPath}
          onChange={(e) => setPemPath(e.target.value)}
          style={inputStyle}
        />

        <input
          type="password"
          placeholder="Password (optional if using .pem)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
        />

        {error && <div style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</div>}

        <button
          type="submit"
          disabled={loading}
          style={{
            padding: '9px 12px',
            borderRadius: 6,
            border: 'none',
            background: 'var(--accent-blue)',
            color: '#0b0f14',
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {loading ? 'Connecting...' : 'Connect'}
        </button>
      </form>
    </div>
  );
}
