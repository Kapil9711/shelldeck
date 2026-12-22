'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Laptop, Radio, RotateCw, Search, Wifi } from 'lucide-react';
import { portBrowserUrls } from './portBrowserUrls.mjs';
import styles from './NetworkPanel.module.css';

interface Port {
  port: number;
  command: string;
  pid: number;
  address?: string;
  protocol?: 'TCP' | 'UDP';
  family?: string;
  url?: string | null;
  lanUrls?: string[];
}

interface LanDevice {
  name: string;
  ip: string | null;
  mac: string | null;
  hostname?: string;
  networkInterface?: string;
  webServices?: Array<{ name: string; url: string }>;
}

interface Scan {
  pending?: boolean;
  ports?: number[];
  error?: boolean;
}

function useInventory<T>(url: string, field: string, interval?: number) {
  const [items, setItems] = useState<T[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!url) return;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoading(true);
    setError(false);

    async function load() {
      try {
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error('Request failed');
        const data = await response.json();
        if (!request.signal.aborted) {
          setItems(data[field] || []);
          setError(false);
        }
      } catch {
        if (!request.signal.aborted) setError(true);
      } finally {
        if (!request.signal.aborted) {
          setLoading(false);
          if (interval) timer = setTimeout(load, interval);
        }
      }
    }

    void load();
    return () => {
      request.abort();
      if (timer) clearTimeout(timer);
    };
  }, [url, field, revision, interval]);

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

type OpenUrl = (url: string) => void;

/** Opens an endpoint in ShellDeck and copies its full URL on request. */
function PortAddress({ url, onOpenUrl }: { url: string; onOpenUrl: OpenUrl }) {
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed' | null>(null);

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  }

  return (
    <div className={styles.endpoint}>
      <a className={styles.url} href={url} onClick={(event) => {
        event.preventDefault();
        onOpenUrl(url);
      }}>{url}</a>
      <button type="button" className={styles.button} onClick={copyUrl} aria-label={`Copy ${url}`} title="Copy URL">
        {copyStatus === 'copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      </button>
      {copyStatus && (
        <span className={styles.copyStatus} role="status">
          {copyStatus === 'copied' ? 'Copied' : 'Copy failed'}
        </span>
      )}
    </div>
  );
}

function OpenPorts({ token, sshId, onOpenUrl }: { token: string; sshId?: string | null; onOpenUrl: OpenUrl }) {
  const query = new URLSearchParams({ token });
  if (sshId) query.set('sshId', sshId);
  const { items, loading, error, refresh } = useInventory<Port>(token ? `/api/ports?${query}` : '', 'ports');

  return (
    <Section title={sshId ? 'SSH host ports' : 'Local ports'} icon={<Radio size={17} />} count={items.length} loading={loading} refresh={refresh}>
      {error && <p className={styles.error} role="status">Could not load ports. Try refreshing.</p>}
      {items.length > 0 ? (
        <ul className={styles.ports}>
          {items.map((item) => {
            const { port, command, pid, address, protocol, family } = item;
            const key = JSON.stringify([port, pid, address, protocol, family]);
            if (!sshId) return <li key={key}><span className={styles.port}>{port}</span></li>;
            const urls = portBrowserUrls(item, false);
            return (
              <li key={key}>
                {urls.length ? (
                  <div className={styles.portLinks}>
                    {urls.map((url) => <PortAddress key={url} url={url} onOpenUrl={onOpenUrl} />)}
                  </div>
                ) : <span className={styles.port}>{address || `:${port}`}</span>}
                <div className={styles.portDetails}>
                  {protocol && <span title={address}>{protocol}</span>}
                  {family && <span>{family}</span>}
                  {pid > 0 && <><span className={styles.command} title={command}>{command}</span><span>PID {pid}</span></>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : !error && (
        <p className={styles.empty} role="status">{loading ? 'Loading ports…' : 'No listening ports found.'}</p>
      )}
    </Section>
  );
}

function LanDevices({ token, onOpenUrl }: { token: string; onOpenUrl: OpenUrl }) {
  const query = new URLSearchParams({ token });
  const { items, loading, error, refresh } = useInventory<LanDevice>(token ? `/api/network/devices?${query}` : '', 'devices', 5000);
  const [filter, setFilter] = useState('');
  const [scans, setScans] = useState<Record<string, Scan>>({});
  const search = filter.trim().toLowerCase();
  const visible = items.filter(({ name, ip, mac, hostname, webServices }) =>
    [name, ip, mac, hostname, ...(webServices || []).map((service) => service.name)]
      .some((value) => value?.toLowerCase().includes(search))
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
          {visible.map(({ name, ip, mac, hostname, networkInterface, webServices }) => {
            const scan = ip ? scans[ip] : undefined;
            const advertisedUrls = new Set(webServices?.map((service) => service.url));
            const scannedUrls = scan?.ports?.map((port) => `http://${ip}:${port}`)
              .filter((url) => !advertisedUrls.has(url)) ?? [];
            return (
              <li className={styles.device} key={ip || hostname}>
                <div className={styles.deviceRow}>
                  <Laptop className={styles.deviceIcon} aria-hidden="true" size={19} />
                  <div className={styles.identity}>
                    <strong title={name}>{name}</strong>
                    <div className={styles.address}>
                      {ip && <span>{ip}</span>}
                      {hostname && hostname !== name && <span>{hostname}</span>}
                      {mac && <span>{mac}</span>}
                      {networkInterface && <span title="Network interface">{networkInterface}</span>}
                    </div>
                  </div>
                  {ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip) && (
                    <button className={styles.button} disabled={scan?.pending} onClick={() => void scanDevicePorts(ip)}>
                      {scan?.pending ? 'Scanning…' : 'Scan ports'}
                    </button>
                  )}
                </div>
                {!!webServices?.length && (
                  <div className={styles.results} aria-label="Advertised web services">
                    {webServices.map((service) => (
                      <div key={service.url}>
                        {service.name && <strong>{service.name}</strong>}
                        <PortAddress url={service.url} onOpenUrl={onOpenUrl} />
                      </div>
                    ))}
                  </div>
                )}
                {scan?.error && <p className={styles.error} role="status">Scan failed. Try again.</p>}
                {(scannedUrls.length > 0 || scan?.ports?.length === 0) && (
                  <div className={styles.results} aria-label="Scan results">
                    {scannedUrls.length ? (
                      scannedUrls.map((url) => <PortAddress key={url} url={url} onOpenUrl={onOpenUrl} />)
                    ) : 'No common ports open'}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (!error || items.length > 0) && (
        <p className={styles.empty} role="status">
          {loading ? 'Loading LAN devices…' : search && items.length ? 'No devices match your filter.' : 'No LAN devices discovered yet.'}
        </p>
      )}
    </Section>
  );
}

/** Shows local bindings, optional SSH host ports, and LAN devices. */
export function NetworkPanel({ token, sshId, onOpenUrl }: { token: string; sshId?: string | null; onOpenUrl: OpenUrl }) {
  return (
    <div className={styles.panel}>
      <div className={styles.grid}>
        <div className={styles.portSections}>
          <OpenPorts token={token} onOpenUrl={onOpenUrl} />
          {sshId && <OpenPorts key={sshId} token={token} sshId={sshId} onOpenUrl={onOpenUrl} />}
        </div>
        <LanDevices token={token} onOpenUrl={onOpenUrl} />
      </div>
    </div>
  );
}
