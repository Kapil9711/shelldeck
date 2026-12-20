'use client';

import { useEffect, useState } from 'react';

interface SystemStats {
  hostname: string;
  platform: string;
  uptimeSec: number;
  loadAvg: number[];
  memUsedPct: number;
  memTotalGb: number;
}

export function SystemWidget({ token }: { token: string }) {
  const [stats, setStats] = useState<SystemStats | null>(null);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      try {
        const res = await fetch(`/api/system?token=${encodeURIComponent(token)}`);
        if (res.ok) setStats(await res.json());
      } catch {
        // Ignore
      }
    };
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [token]);

  if (!stats) {
    return <div style={{ padding: 12, fontSize: 12, color: 'var(--text-muted)' }}>Loading stats...</div>;
  }

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
      <div>
        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Host</div>
        <div style={{ fontWeight: 500 }}>{stats.hostname} ({stats.platform})</div>
      </div>
      <div>
        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Memory ({stats.memTotalGb} GB)</div>
        <div style={{ marginTop: 4, height: 6, background: 'var(--bg-root)', borderRadius: 3, overflow: 'hidden' }}>
          <div style={{ width: `${stats.memUsedPct}%`, height: '100%', background: 'var(--accent)' }} />
        </div>
        <div style={{ marginTop: 3, fontSize: 11 }}>{stats.memUsedPct}% used</div>
      </div>
      <div>
        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Load Average (1m / 5m / 15m)</div>
        <div style={{ fontFamily: 'monospace', marginTop: 2 }}>{stats.loadAvg.join('  ')}</div>
      </div>
    </div>
  );
}
