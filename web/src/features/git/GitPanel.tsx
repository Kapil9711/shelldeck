'use client';

import { useEffect, useState } from 'react';
import { Check, GitBranch, Minus, Plus, RotateCw, X } from 'lucide-react';

interface GitFile {
  path: string;
  status: string;
}

interface GitStatus {
  isRepo: boolean;
  branch: string;
  staged: GitFile[];
  unstaged: GitFile[];
}

interface GitPanelProps {
  token: string;
  termId: string;
}

export function GitPanel({ token, termId }: GitPanelProps) {
  const [cwd, setCwd] = useState('');
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [diffModal, setDiffModal] = useState<{ filePath: string; staged: boolean; diff: string } | null>(null);

  const openDiff = async (filePath: string, staged: boolean) => {
    if (!token) return;
    const res = await fetch(
      `/api/git/diff?token=${encodeURIComponent(token)}&cwd=${encodeURIComponent(cwd)}&filePath=${encodeURIComponent(filePath)}&staged=${staged}`
    );
    if (res.ok) {
      setDiffModal(await res.json());
    }
  };

  const loadStatus = async () => {
    if (!token) return;
    setError('');
    try {
      const cwdRes = await fetch(
        `/api/terminal/cwd?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(termId)}`
      );
      const cwdData = await cwdRes.json();
      const targetCwd = cwdData.cwd || '';
      setCwd(targetCwd);

      const res = await fetch(
        `/api/git/status?token=${encodeURIComponent(token)}&cwd=${encodeURIComponent(targetCwd)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load git status');
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Git error');
    }
  };

  useEffect(() => {
    loadStatus();
    const id = setInterval(loadStatus, 3000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, termId]);

  const postGit = async (endpoint: string, body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${endpoint}?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cwd, ...body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Git action failed');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Git action failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitAll = async () => {
    if (!message.trim()) return;
    if (status && status.staged.length === 0 && status.unstaged.length > 0) {
      await postGit('/api/git/stage-all', {});
    }
    await postGit('/api/git/commit', { message });
    setMessage('');
  };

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
          padding: '8px 10px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <GitBranch size={13} color="var(--accent)" />
          <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {status?.isRepo ? status.branch || 'detached' : 'Not a git repo'}
          </span>
        </div>
        <button
          onClick={loadStatus}
          title="Refresh Git status"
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

      {error && <div style={{ padding: 8, color: 'var(--danger)' }}>{error}</div>}

      {status?.isRepo && (
        <>
          <div style={{ padding: 8, borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              placeholder="Commit message..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleCommitAll();
              }}
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 5,
                border: '1px solid var(--border)',
                background: 'var(--bg-root)',
                color: 'var(--text-primary)',
                fontSize: 12,
              }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                disabled={busy || !message.trim()}
                onClick={handleCommitAll}
                style={{
                  flex: 1,
                  padding: '6px 8px',
                  borderRadius: 5,
                  border: 'none',
                  background: 'var(--accent)',
                  color: '#0b0f14',
                  fontWeight: 600,
                  fontSize: 11.5,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                <Check size={12} /> Commit {status.staged.length > 0 ? 'Staged' : 'All'}
              </button>
              <button
                disabled={busy || status.unstaged.length === 0}
                onClick={() => postGit('/api/git/stage-all', {})}
                style={{
                  padding: '6px 8px',
                  borderRadius: 5,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                  fontSize: 11.5,
                  cursor: 'pointer',
                }}
              >
                Stage All
              </button>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600, marginBottom: 4 }}>
                STAGED ({status.staged.length})
              </div>
              {status.staged.map((f) => (
                <div
                  key={`s-${f.path}`}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '3px 4px', gap: 6 }}
                >
                  <span
                    onClick={() => openDiff(f.path, true)}
                    title="View diff"
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', flex: 1 }}
                  >
                    <span style={{ color: 'var(--accent)', marginRight: 6 }}>{f.status}</span>
                    {f.path}
                  </span>
                  <button
                    onClick={() => postGit('/api/git/unstage', { filePath: f.path })}
                    title="Unstage"
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
                  >
                    <Minus size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 4 }}>
                WORKING TREE ({status.unstaged.length})
              </div>
              {status.unstaged.map((f) => (
                <div
                  key={`u-${f.path}`}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '3px 4px', gap: 6 }}
                >
                  <span
                    onClick={() => openDiff(f.path, false)}
                    title="View diff"
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', flex: 1 }}
                  >
                    <span style={{ color: '#f0883e', marginRight: 6 }}>{f.status}</span>
                    {f.path}
                  </span>
                  <button
                    onClick={() => postGit('/api/git/stage', { filePath: f.path })}
                    title="Stage file"
                    style={{ background: 'transparent', border: 'none', color: 'var(--accent)', cursor: 'pointer', display: 'flex' }}
                  >
                    <Plus size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {diffModal && (
        <div
          style={{
            position: 'fixed',
            inset: 18,
            maxWidth: 800,
            margin: '0 auto',
            zIndex: 120,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
          }}
        >
          <div
            style={{
              padding: '10px 14px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--bg-elevated)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {diffModal.filePath}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  padding: '2px 7px',
                  borderRadius: 4,
                  background: diffModal.staged ? 'rgba(63, 185, 80, 0.15)' : 'rgba(240, 136, 62, 0.15)',
                  color: diffModal.staged ? 'var(--accent)' : '#f0883e',
                }}
              >
                {diffModal.staged ? 'STAGED' : 'WORKING TREE'}
              </span>
            </div>
            <button
              onClick={() => setDiffModal(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <X size={16} />
            </button>
          </div>
          <div
            style={{
              flex: 1,
              overflow: 'auto',
              background: 'var(--bg-root)',
              padding: '10px 0',
              fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
              fontSize: 12,
              lineHeight: 1.55,
            }}
          >
            {diffModal.diff.split('\n').map((line, i) => {
              let bg = 'transparent';
              let color = 'var(--text-primary)';
              if (line.startsWith('+') && !line.startsWith('+++')) {
                bg = 'rgba(63, 185, 80, 0.14)';
                color = '#3fb950';
              } else if (line.startsWith('-') && !line.startsWith('---')) {
                bg = 'rgba(248, 81, 73, 0.14)';
                color = '#f85149';
              } else if (line.startsWith('@@')) {
                bg = 'rgba(88, 166, 255, 0.1)';
                color = '#58a6ff';
              } else if (line.startsWith('diff ') || line.startsWith('index ')) {
                color = 'var(--text-muted)';
              }
              return (
                <div
                  key={i}
                  style={{
                    padding: '0 14px',
                    background: bg,
                    color,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  <span style={{ display: 'inline-block', width: 38, color: 'var(--text-muted)', userSelect: 'none' }}>
                    {i + 1}
                  </span>
                  {line || ' '}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
