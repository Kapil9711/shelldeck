'use client';

import { useEffect, useState } from 'react';

interface SystemStats {
  hostname: string;
  platform: string;
  cpus?: number;
  cpuModel?: string;
  uptimeSec: number;
  loadAvg: number[];
  memUsedPct: number;
  memUsedGb?: number;
  memTotalGb: number;
}

export function SystemWidget({ token, sshId }: { token: string; sshId?: string | null }) {
  const [stats, setStats] = useState<SystemStats | null>(null);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      try {
        const q = new URLSearchParams({ token });
        if (sshId) q.set('sshId', sshId);
        const res = await fetch(`/api/system?${q.toString()}`);
        if (res.ok) setStats(await res.json());
      } catch {
        // Ignore
      }
    };
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [token, sshId]);

  if (!stats) {
    return <div style={{ padding: 14, fontSize: 12, color: 'var(--text-muted)' }}>Loading system stats...</div>;
  }

  const formatUptime = (sec: number) => {
    if (!sec) return 'Remote host';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `${h}h ${m}m`;
  };

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12.5 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Hostname</div>
          <div style={{ fontWeight: 600 }}>{stats.hostname}</div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Platform</div>
          <div style={{ fontWeight: 500 }}>{stats.platform}</div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>CPU</div>
          <div style={{ fontWeight: 500 }}>
            {stats.cpus || '-'} cores {stats.cpuModel ? `(${stats.cpuModel})` : ''}
          </div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Uptime</div>
          <div style={{ fontWeight: 500 }}>{formatUptime(stats.uptimeSec)}</div>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
          <span>Memory</span>
          <span>
            {stats.memUsedGb ?? '-'} GB / {stats.memTotalGb} GB ({stats.memUsedPct}%)
          </span>
        </div>
        <div style={{ marginTop: 6, height: 8, background: 'var(--bg-root)', borderRadius: 4, overflow: 'hidden' }}>
          <div
            style={{
              width: `${stats.memUsedPct}%`,
              height: '100%',
              background: stats.memUsedPct > 85 ? 'var(--danger)' : 'var(--accent)',
            }}
          />
        </div>
      </div>

      <div>
        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Load Average (1m / 5m / 15m)</div>
        <div style={{ fontFamily: 'monospace', marginTop: 4, fontSize: 13 }}>{stats.loadAvg.join('   ')}</div>
      </div>
    </div>
  );
}
