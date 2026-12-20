'use client';

import { useEffect, useState } from 'react';
import { RotateCw, Wifi } from 'lucide-react';

interface LocalPort {
  port: number;
  command: string;
  pid: number;
}

interface LanDevice {
  name: string;
  ip: string;
  mac: string;
}

export function NetworkPanel({ token, sshId }: { token: string; sshId?: string | null }) {
  const [ports, setPorts] = useState<LocalPort[]>([]);
  const [devices, setDevices] = useState<LanDevice[]>([]);
  const [scanned, setScanned] = useState<Record<string, number[]>>({});
  const [scanningIp, setScanningIp] = useState<string | null>(null);

  const loadLocal = async () => {
    if (!token) return;
    const q = new URLSearchParams({ token });
    if (sshId) q.set('sshId', sshId);
    const res = await fetch(`/api/ports?${q.toString()}`);
    if (res.ok) setPorts((await res.json()).ports || []);
  };

  const loadDevices = async () => {
    if (!token) return;
    const res = await fetch(`/api/network/devices?token=${encodeURIComponent(token)}`);
    if (res.ok) setDevices((await res.json()).devices || []);
  };

  useEffect(() => {
    loadLocal();
    loadDevices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const scanDevicePorts = async (ip: string) => {
    setScanningIp(ip);
    try {
      const res = await fetch(`/api/network/scan?token=${encodeURIComponent(token)}&ip=${encodeURIComponent(ip)}`);
      if (res.ok) {
        const data = await res.json();
        setScanned((prev) => ({ ...prev, [ip]: data.openPorts || [] }));
      }
    } finally {
      setScanningIp(null);
    }
  };

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', background: 'var(--bg-panel)', fontSize: 12, overflow: 'hidden' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border)' }}>
        <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600 }}>
          <span>This Device Open Ports ({ports.length})</span>
          <button onClick={loadLocal} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}>
            <RotateCw size={12} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
          {ports.map((p) => (
            <div key={p.port} style={{ padding: '6px 8px', borderRadius: 6, background: 'var(--bg-root)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--accent)', fontFamily: 'monospace', fontWeight: 600 }}>:{p.port}</span>
              <span style={{ color: 'var(--text-primary)' }}>{p.command}</span>
              <span style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>PID {p.pid}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ flex: 1.2, display: 'flex', flexDirection: 'column', background: 'var(--bg-root)' }}>
        <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', background: 'var(--bg-panel)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Wifi size={13} color="var(--accent-blue)" /> Wi-Fi / LAN Devices ({devices.length})
          </span>
          <button onClick={loadDevices} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}>
            <RotateCw size={12} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {devices.map((d) => (
            <div key={d.ip} style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg-panel)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{d.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{d.ip} · {d.mac}</div>
                </div>
                <button
                  onClick={() => scanDevicePorts(d.ip)}
                  disabled={scanningIp === d.ip}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'var(--accent-blue)',
                    color: '#0b0f14',
                    fontWeight: 600,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {scanningIp === d.ip ? 'Scanning...' : 'Scan Ports'}
                </button>
              </div>
              {scanned[d.ip] && (
                <div style={{ fontSize: 11, fontFamily: 'monospace', color: scanned[d.ip].length ? 'var(--accent)' : 'var(--text-muted)' }}>
                  {scanned[d.ip].length ? `Open: ${scanned[d.ip].map((p) => `:${p}`).join(', ')}` : 'No common ports open'}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
