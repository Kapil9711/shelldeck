'use client';

import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';

interface SshProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  pemPath?: string;
}

interface SshModalProps {
  open: boolean;
  token: string;
  onClose: () => void;
  onConnected: (session: { id: string; label: string }) => void;
}

export function SshModal({ open, token, onClose, onConnected }: SshModalProps) {
  const [sshCommand, setSshCommand] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [username, setUsername] = useState('ubuntu');
  const [pemPath, setPemPath] = useState('');
  const [password, setPassword] = useState('');
  const [saveProfile, setSaveProfile] = useState(true);
  const [profiles, setProfiles] = useState<SshProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !token) return;
    fetch(`/api/ssh/profiles?token=${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : { profiles: [] }))
      .then((d) => setProfiles(d.profiles || []))
      .catch(() => {});
  }, [open, token]);

  if (!open) return null;

  const connectWith = async (payload: { host: string; port: number; username: string; pemPath?: string; password?: string; saveProfile?: boolean }) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/ssh/connect?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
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

  const applySshCommand = (raw: string) => {
    setSshCommand(raw);
    const pemMatch = raw.match(/(?:^|\s)-i\s+(?:"([^"]+)"|'([^']+)'|(\S+))/);
    if (pemMatch) {
      setPemPath(pemMatch[1] || pemMatch[2] || pemMatch[3] || '');
    }
    const portMatch = raw.match(/(?:^|\s)-p\s+(\d+)/);
    if (portMatch) {
      setPort(portMatch[1]);
    }
    const targetMatch = raw.match(/(?:^|\s)([^\s@]+)@([^\s]+)/);
    if (targetMatch) {
      setUsername(targetMatch[1]);
      setHost(targetMatch[2]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await connectWith({
      host,
      port: Number(port) || 22,
      username,
      pemPath: pemPath.trim() || undefined,
      password: password || undefined,
      saveProfile,
    });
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

        <input
          placeholder='Paste ssh command (e.g. ssh -i "key.pem" ubuntu@host)'
          value={sshCommand}
          onChange={(e) => applySshCommand(e.target.value)}
          style={inputStyle}
        />

        {profiles.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>SAVED PROFILES</div>
            {profiles.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '5px 8px',
                  borderRadius: 6,
                  background: 'var(--bg-root)',
                  border: '1px solid var(--border)',
                  fontSize: 12,
                }}
              >
                <span
                  onClick={() => {
                    if (p.pemPath) {
                      connectWith({ host: p.host, port: p.port, username: p.username, pemPath: p.pemPath });
                    } else {
                      setHost(p.host);
                      setPort(String(p.port));
                      setUsername(p.username);
                      setPemPath('');
                      setError('Enter password for this saved profile and click Connect.');
                    }
                  }}
                  style={{ cursor: 'pointer', flex: 1, color: 'var(--accent-blue)' }}
                >
                  {p.name} ({p.port})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch(`/api/ssh/profiles/${encodeURIComponent(p.id)}?token=${encodeURIComponent(token)}`, { method: 'DELETE' });
                    if (res.ok) setProfiles((await res.json()).profiles || []);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'flex' }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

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

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}>
          <input type="checkbox" checked={saveProfile} onChange={(e) => setSaveProfile(e.target.checked)} />
          Save host profile for 1-click reconnect
        </label>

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
