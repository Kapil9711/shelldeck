'use client';

import { useEffect, useMemo, useState } from 'react';
import { RotateCw, X } from 'lucide-react';

interface ProcessItem {
  pid: number;
  cpu: number;
  mem: number;
  name: string;
}

interface ProcessDetails {
  pid: number;
  ppid: string;
  user: string;
  stat: string;
  etime: string;
  cpu: string;
  mem: string;
  command: string;
  threads: number;
  ports: string[];
  env: string;
}

export function ProcessesPanel({ token, sshId }: { token: string; sshId?: string | null }) {
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'cpu' | 'mem' | 'pid' | 'name'>('cpu');
  const [sortAsc, setSortAsc] = useState(false);
  const [selected, setSelected] = useState<ProcessDetails | null>(null);
  const [killTarget, setKillTarget] = useState<ProcessItem | null>(null);

  const load = async () => {
    if (!token) return;
    try {
      const q = new URLSearchParams({ token });
      if (sshId) q.set('sshId', sshId);
      const res = await fetch(`/api/processes?${q.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setProcesses(data.processes || []);
      }
    } catch {
      // Ignore
    }
  };

  const loadDetails = async (pid: number) => {
    if (!token) return;
    const res = await fetch(`/api/processes/${pid}?token=${encodeURIComponent(token)}`);
    if (res.ok) setSelected(await res.json());
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 2500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? processes.filter((p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q))
      : processes;

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else cmp = a[sortBy] - b[sortBy];
      return sortAsc ? cmp : -cmp;
    });
  }, [processes, search, sortBy, sortAsc]);

  const toggleSort = (col: 'cpu' | 'mem' | 'pid' | 'name') => {
    if (sortBy === col) setSortAsc((v) => !v);
    else {
      setSortBy(col);
      setSortAsc(col === 'name' || col === 'pid');
    }
  };

  const handleKill = async () => {
    if (!killTarget || !token) return;
    await fetch(`/api/processes/kill?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid: killTarget.pid, sshId: sshId || undefined }),
    });
    if (selected?.pid === killTarget.pid) setSelected(null);
    setKillTarget(null);
    load();
  };

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', background: 'var(--bg-panel)', fontSize: 11.5, overflow: 'hidden' }}>
      <div style={{ width: 380, flexShrink: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border)' }}>
        <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            placeholder="Search process or PID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: 1,
              padding: '4px 8px',
              borderRadius: 5,
              border: '1px solid var(--border)',
              background: 'var(--bg-root)',
              color: 'var(--text-primary)',
              fontSize: 11.5,
            }}
          />
          <button
            onClick={load}
            title="Refresh"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              borderRadius: 4,
              padding: 4,
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <RotateCw size={12} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '52px 46px 46px 1fr 20px',
            padding: '5px 8px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-elevated)',
            color: 'var(--text-muted)',
            fontWeight: 600,
            fontSize: 10.5,
            userSelect: 'none',
          }}
        >
          <span onClick={() => toggleSort('pid')} style={{ cursor: 'pointer' }}>PID</span>
          <span onClick={() => toggleSort('cpu')} style={{ cursor: 'pointer' }}>CPU%</span>
          <span onClick={() => toggleSort('mem')} style={{ cursor: 'pointer' }}>MEM%</span>
          <span onClick={() => toggleSort('name')} style={{ cursor: 'pointer' }}>COMMAND</span>
          <span />
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {filtered.slice(0, 150).map((p) => (
            <div
              key={p.pid}
              onClick={() => loadDetails(p.pid)}
              style={{
                display: 'grid',
                gridTemplateColumns: '52px 46px 46px 1fr 20px',
                padding: '4px 8px',
                borderBottom: '1px solid rgba(35,44,56,0.45)',
                alignItems: 'center',
                fontFamily: 'monospace',
                cursor: 'pointer',
                background: selected?.pid === p.pid ? 'var(--bg-hover)' : 'transparent',
              }}
            >
              <span style={{ color: 'var(--text-muted)' }}>{p.pid}</span>
              <span style={{ color: p.cpu > 20 ? '#f0883e' : 'var(--accent)' }}>{p.cpu.toFixed(1)}</span>
              <span style={{ color: 'var(--accent-blue)' }}>{p.mem.toFixed(1)}</span>
              <span title={p.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
                {p.name.split('/').pop() || p.name}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setKillTarget(p);
                }}
                title="Kill process"
                style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'flex', padding: 0 }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {selected ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg-root)', overflow: 'hidden' }}>
          <div style={{ padding: '6px 10px', borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600 }}>PID {selected.pid}</span>
            <button onClick={() => setSelected(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}>
              <X size={13} />
            </button>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11.5 }}>
            <div><span style={{ color: 'var(--text-muted)' }}>User:</span> {selected.user} · <span style={{ color: 'var(--text-muted)' }}>PPID:</span> {selected.ppid}</div>
            <div><span style={{ color: 'var(--text-muted)' }}>Threads:</span> {selected.threads} · <span style={{ color: 'var(--text-muted)' }}>Uptime:</span> {selected.etime}</div>
            <div><span style={{ color: 'var(--text-muted)' }}>CPU:</span> {selected.cpu}% · <span style={{ color: 'var(--text-muted)' }}>MEM:</span> {selected.mem}%</div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 2 }}>Listening Ports / Network ({selected.ports.length})</div>
              {selected.ports.length === 0 ? (
                <div style={{ color: 'var(--text-muted)' }}>None</div>
              ) : (
                selected.ports.map((pt, i) => (
                  <div key={i} style={{ fontFamily: 'monospace', fontSize: 10.5, color: 'var(--accent-blue)', wordBreak: 'break-all' }}>{pt}</div>
                ))
              )}
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 2 }}>Command</div>
              <div style={{ fontFamily: 'monospace', fontSize: 10.5, wordBreak: 'break-all' }}>{selected.command}</div>
            </div>
            {selected.env && (
              <div>
                <div style={{ color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>Environment</div>
                <div
                  style={{
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontFamily: 'monospace',
                    fontSize: 11,
                  }}
                >
                  {(selected.env.match(/[A-Za-z_][A-Za-z0-9_]*=[^\s]*/g) || []).map((pair, idx) => {
                    const eq = pair.indexOf('=');
                    const k = pair.slice(0, eq);
                    const v = pair.slice(eq + 1);
                    return (
                      <div key={idx} style={{ display: 'flex', gap: 6, wordBreak: 'break-all' }}>
                        <span style={{ color: '#9cdcfe', flexShrink: 0 }}>{k}:</span>
                        <span style={{ color: '#ce9178' }}>{v || '""'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
          Select a process from the sidebar to inspect its ports, threads, command, and environment.
        </div>
      )}

      {killTarget && (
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
              width: 320,
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600 }}>Kill Process?</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Send SIGTERM to <strong style={{ color: 'var(--text-primary)' }}>{killTarget.name.split('/').pop()}</strong> (PID {killTarget.pid})?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setKillTarget(null)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleKill}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: 'none',
                  background: 'var(--danger)',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Kill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
