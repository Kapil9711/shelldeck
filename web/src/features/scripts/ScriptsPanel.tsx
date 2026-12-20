'use client';

import { useEffect, useState } from 'react';
import { Play, RotateCw } from 'lucide-react';

interface ScriptsPanelProps {
  token: string;
  termId: string;
}

export function ScriptsPanel({ token, termId }: ScriptsPanelProps) {
  const [cwd, setCwd] = useState('');
  const [busy, setBusy] = useState(false);
  const [scripts, setScripts] = useState<Record<string, string>>({});
  const [hasPkg, setHasPkg] = useState(false);

  const load = async () => {
    if (!token) return;
    const statusRes = await fetch(
      `/api/terminal/status?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(termId)}`
    );
    if (!statusRes.ok) return;
    const statusData = await statusRes.json();
    setCwd(statusData.cwd);
    setBusy(Boolean(statusData.busy));

    const scriptsRes = await fetch(
      `/api/scripts?token=${encodeURIComponent(token)}&cwd=${encodeURIComponent(statusData.cwd)}`
    );
    if (scriptsRes.ok) {
      const sData = await scriptsRes.json();
      setHasPkg(Boolean(sData.hasPackageJson));
      setScripts(sData.scripts || {});
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, termId]);

  const runScript = (name: string) => {
    window.dispatchEvent(
      new CustomEvent(`shelldeck:send-to-terminal-${termId}`, {
        detail: `npm run ${name}\r`,
      })
    );
  };

  const entries = Object.entries(scripts);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'var(--bg-panel)',
        display: 'flex',
        flexDirection: 'column',
        fontSize: 12,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '6px 10px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <span
          style={{
            fontSize: 11,
            padding: '2px 7px',
            borderRadius: 4,
            background: busy ? 'rgba(248, 81, 73, 0.15)' : 'rgba(63, 185, 80, 0.15)',
            color: busy ? 'var(--danger)' : 'var(--accent)',
            fontWeight: 500,
          }}
        >
          {busy ? 'Busy (process running)' : 'Terminal Free'}
        </span>
        <button
          onClick={load}
          title="Refresh scripts"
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

      <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {!hasPkg ? (
          <div style={{ color: 'var(--text-muted)', padding: 6 }}>
            No <code>package.json</code> found in <code>{cwd || '~'}</code>.
          </div>
        ) : entries.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: 6 }}>No scripts in package.json.</div>
        ) : (
          entries.map(([name, cmd]) => (
            <div
              key={name}
              style={{
                padding: '7px 9px',
                borderRadius: 6,
                background: 'var(--bg-root)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{name}</div>
                <div
                  title={cmd}
                  style={{
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    fontFamily: 'monospace',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cmd}
                </div>
              </div>
              {!busy && (
                <button
                  onClick={() => runScript(name)}
                  title={`Run npm run ${name}`}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: 'var(--accent)',
                    color: '#0b0f14',
                    fontWeight: 600,
                    fontSize: 11,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    flexShrink: 0,
                  }}
                >
                  <Play size={11} /> Run
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
