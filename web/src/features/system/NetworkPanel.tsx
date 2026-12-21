'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Laptop, Radio, RotateCw, Search, Wifi } from 'lucide-react';
import styles from './NetworkPanel.module.css';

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

interface Scan {
  pending?: boolean;
  ports?: number[];
  error?: boolean;
}

function useInventory<T>(url: string, field: string) {
  const [items, setItems] = useState<T[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!url) return;
    const request = new AbortController();
    setLoading(true);
    setError(false);

    async function load() {
      try {
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error('Request failed');
        const data = await response.json();
        if (!request.signal.aborted) setItems(data[field] || []);
      } catch {
        if (!request.signal.aborted) setError(true);
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => request.abort();
  }, [url, field, revision]);

  return { items, loading, error, refresh: () => setRevision((value) => value + 1) };
}

function Section({ title, icon, count, loading, refresh, children }: {
  title: string;
  icon: ReactNode;
  count: number;
  loading: boolean;
  refresh: () => void;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-label={title} aria-busy={loading}>
      <header className={styles.header}>
        <span className={styles.icon}>{icon}</span>
        <h2>{title}</h2>
        <span className={styles.count}>{count}</span>
        <button
          className={styles.button}
          onClick={refresh}
          disabled={loading}
          aria-label={`Refresh ${title.toLowerCase()}`}
          title={`Refresh ${title.toLowerCase()}`}
        >
          <RotateCw size={15} className={loading ? styles.spinning : undefined} />
        </button>
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}

function OpenPorts({ token, sshId }: { token: string; sshId?: string | null }) {
  const query = new URLSearchParams({ token });
  if (sshId) query.set('sshId', sshId);
  const { items, loading, error, refresh } = useInventory<LocalPort>(token ? `/api/ports?${query}` : '', 'ports');

  return (
    <Section title={sshId ? 'SSH host ports' : 'Open ports'} icon={<Radio size={17} />} count={items.length} loading={loading} refresh={refresh}>
      {error && <p className={styles.error} role="status">Could not load ports. Try refreshing.</p>}
      {items.length > 0 ? (
        <table className={styles.ports}>
          <thead><tr><th>Port</th><th>Process</th><th>PID</th></tr></thead>
          <tbody>
            {items.map(({ port, command, pid }) => (
              <tr key={port}>
                <td><span className={styles.port}>:{port}</span></td>
                <td><span className={styles.command} title={pid ? command : undefined}>{pid ? command : 'Unavailable'}</span></td>
                <td>{pid || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : !error && (
        <p className={styles.empty} role="status">{loading ? 'Loading ports…' : 'No listening ports found.'}</p>
      )}
    </Section>
  );
}

function LanDevices({ token }: { token: string }) {
  const query = new URLSearchParams({ token });
  const { items, loading, error, refresh } = useInventory<LanDevice>(token ? `/api/network/devices?${query}` : '', 'devices');
  const [filter, setFilter] = useState('');
  const [scans, setScans] = useState<Record<string, Scan>>({});
  const search = filter.trim().toLowerCase();
  const visible = items.filter(({ name, ip, mac }) =>
    [name, ip, mac].some((value) => value.toLowerCase().includes(search))
  );

  async function scanDevicePorts(ip: string) {
    setScans((previous) => ({ ...previous, [ip]: { pending: true } }));
    try {
      const response = await fetch(`/api/network/scan?${new URLSearchParams({ token, ip })}`);
      if (!response.ok) throw new Error('Scan failed');
      const { openPorts } = await response.json();
      setScans((previous) => ({ ...previous, [ip]: { ports: openPorts } }));
    } catch {
      setScans((previous) => ({ ...previous, [ip]: { error: true } }));
    }
  }

  return (
    <Section title="LAN devices" icon={<Wifi size={17} />} count={items.length} loading={loading} refresh={refresh}>
      {error && <p className={styles.error} role="status">Could not load LAN devices. Try refreshing.</p>}
      {items.length > 0 && (
        <label className={styles.search}>
          <Search aria-hidden="true" size={15} />
          <input type="search" aria-label="Filter LAN devices" placeholder="Filter by name, IP, or MAC" value={filter} onChange={(event) => setFilter(event.target.value)} />
        </label>
      )}
      {visible.length > 0 ? (
        <ul className={styles.devices}>
          {visible.map(({ name, ip, mac }) => {
            const scan = scans[ip];
            return (
              <li className={styles.device} key={ip}>
                <div className={styles.deviceRow}>
                  <Laptop className={styles.deviceIcon} aria-hidden="true" size={19} />
                  <div className={styles.identity}>
                    <strong title={name}>{name}</strong>
                    <div className={styles.address}><span>{ip}</span><span>{mac}</span></div>
                  </div>
                  <button className={styles.button} disabled={scan?.pending} onClick={() => void scanDevicePorts(ip)}>
                    {scan?.pending ? 'Scanning…' : 'Scan ports'}
                  </button>
                </div>
                {scan?.error && <p className={styles.error} role="status">Scan failed. Try again.</p>}
                {scan?.ports && (
                  <div className={styles.results} role="status">
                    {scan.ports.length ? (
                      <>Open ports {scan.ports.map((port) => <span className={styles.port} key={port}>:{port}</span>)}</>
                    ) : 'No common ports open'}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (!error || items.length > 0) && (
        <p className={styles.empty} role="status">
          {loading ? 'Loading LAN devices…' : search && items.length ? 'No devices match your filter.' : 'No LAN devices found in the neighbor cache.'}
        </p>
      )}
    </Section>
  );
}

export function NetworkPanel({ token, sshId }: { token: string; sshId?: string | null }) {
  return (
    <div className={styles.panel}>
      <div className={styles.grid}>
        <OpenPorts key={sshId || 'local'} token={token} sshId={sshId} />
        <LanDevices token={token} />
      </div>
    </div>
  );
}
