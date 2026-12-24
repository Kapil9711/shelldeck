'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Edit2, FileCog, GitBranch, Globe, Minus, Plus, RotateCw, Trash2, X } from 'lucide-react';

interface GitFile {
  path: string;
  status: string;
}

interface GitStatus {
  isRepo: boolean;
  branch: string;
  conflicts?: GitFile[];
  staged: GitFile[];
  unstaged: GitFile[];
}

interface GitPanelProps {
  token: string;
  termId: string;
  onOpenFile?: (filePath: string) => void;
}

export function GitPanel({ token, termId, onOpenFile }: GitPanelProps) {
  const [cwd, setCwd] = useState('');
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [diffModal, setDiffModal] = useState<{ filePath: string; staged: boolean; diff: string } | null>(null);
  const [commits, setCommits] = useState<Array<{ hash: string; message: string; time: string }>>([]);
  const [branches, setBranches] = useState<Array<{ name: string; current: boolean }>>([]);
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [showCommitBox, setShowCommitBox] = useState(true);
  const [showCommits, setShowCommits] = useState(false);
  const [showBranches, setShowBranches] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'checkout'; ref: string; label: string }
    | { kind: 'delete-branch'; name: string }
    | null
  >(null);
  const [renameModal, setRenameModal] = useState<{ oldName: string; newName: string } | null>(null);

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
      if (data.isRepo) {
        const detRes = await fetch(
          `/api/git/details?token=${encodeURIComponent(token)}&cwd=${encodeURIComponent(targetCwd)}`
        );
        if (detRes.ok) {
          const det = await detRes.json();
          setCommits(det.commits || []);
          setBranches(det.branches || []);
          setRemoteBranches(det.remoteBranches || []);
        }
      }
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {status?.isRepo && onOpenFile && (
            <button
              onClick={() => onOpenFile(`${cwd}/.git/config`)}
              title="Open local .git/config"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--accent-blue)',
                borderRadius: 4,
                padding: 4,
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <FileCog size={12} />
            </button>
          )}
          {onOpenFile && (
            <button
              onClick={() => onOpenFile('~/.gitconfig')}
              title="Open global ~/.gitconfig"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--accent)',
                borderRadius: 4,
                padding: 4,
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <Globe size={12} />
            </button>
          )}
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
      </div>

      {error && <div style={{ padding: 8, color: 'var(--danger)' }}>{error}</div>}

      {status?.isRepo && (
        <>
          <div style={{ padding: 8, borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button
              onClick={() => setShowCommitBox((v) => !v)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: 0,
              }}
            >
              {showCommitBox ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              CHANGES & COMMIT
            </button>
            {showCommitBox && (
              <>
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
              </>
            )}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {showCommitBox && (
              <>
                {status.conflicts && status.conflicts.length > 0 && (
                  <div style={{ paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 11, color: 'var(--danger)', fontWeight: 600, marginBottom: 4 }}>
                      MERGE CONFLICTS ({status.conflicts.length})
                    </div>
                    {status.conflicts.map((f) => (
                      <div
                        key={`c-${f.path}`}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '3px 4px', gap: 6 }}
                      >
                        <span
                          onClick={() => (onOpenFile ? onOpenFile(`${cwd}/${f.path}`) : openDiff(f.path, false))}
                          title="Resolve conflict in editor"
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            flex: 1,
                            color: 'var(--danger)',
                          }}
                        >
                          <span style={{ fontWeight: 600, marginRight: 6 }}>{f.status}</span>
                          {f.path}
                        </span>
                        <button
                          onClick={() => postGit('/api/git/stage', { filePath: f.path })}
                          title="Mark as resolved (stage file)"
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent)', cursor: 'pointer', display: 'flex' }}
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ paddingBottom: 6 }}>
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

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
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
              </>
            )}

            {showCommits && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <button
                  onClick={() => setShowCommits(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: 0,
                    marginBottom: 4,
                  }}
                >
                  <ChevronDown size={12} />
                  COMMIT HISTORY ({commits.length})
                </button>
                {commits.map((c) => (
                  <div
                    key={c.hash}
                    onClick={() => setConfirmAction({ kind: 'checkout', ref: c.hash, label: `${c.hash} (${c.message})` })}
                    title="Click to checkout this commit"
                    style={{
                      padding: '4px 6px',
                      borderRadius: 4,
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 6,
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ color: 'var(--accent-blue)', fontFamily: 'monospace', marginRight: 6 }}>{c.hash}</span>
                      {c.message}
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: 10.5, flexShrink: 0 }}>{c.time}</span>
                  </div>
                ))}
              </div>
            )}

            {showBranches && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <button
                  onClick={() => setShowBranches(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: 0,
                    marginBottom: 4,
                  }}
                >
                  <ChevronDown size={12} />
                  LOCAL BRANCHES ({branches.length})
                </button>
                {branches.map((b) => (
                  <div
                    key={b.name}
                    style={{
                      padding: '4px 6px',
                      borderRadius: 4,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                    }}
                  >
                    <span
                      onClick={() => !b.current && postGit('/api/git/checkout', { ref: b.name })}
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        cursor: b.current ? 'default' : 'pointer',
                        color: b.current ? 'var(--accent)' : 'var(--text-primary)',
                        fontWeight: b.current ? 600 : 400,
                        flex: 1,
                      }}
                    >
                      {b.current ? `● ${b.name}` : b.name}
                    </span>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button
                        onClick={() => setRenameModal({ oldName: b.name, newName: b.name })}
                        title="Rename branch"
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
                      >
                        <Edit2 size={11} />
                      </button>
                      {!b.current && (
                        <button
                          onClick={() => setConfirmAction({ kind: 'delete-branch', name: b.name })}
                          title="Delete branch"
                          style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'flex' }}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {remoteBranches.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                    <div
                      style={{
                        color: 'var(--text-muted)',
                        fontSize: 11,
                        fontWeight: 600,
                        marginBottom: 4,
                      }}
                    >
                      ORIGIN BRANCHES ({remoteBranches.length})
                    </div>
                    {remoteBranches.map((name) => (
                      <div
                        key={name}
                        style={{
                          padding: '4px 6px',
                          borderRadius: 4,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span
                          onClick={() => postGit('/api/git/checkout', { ref: name })}
                          title={`Switch to ${name}`}
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            color: 'var(--text-secondary)',
                            flex: 1,
                          }}
                        >
                          {name}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {(!showCommits || !showBranches) && (
            <div
              style={{
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-elevated)',
                padding: '6px 8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                flexShrink: 0,
              }}
            >
              {!showCommits && (
                <button
                  onClick={() => setShowCommits(true)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 0',
                  }}
                >
                  <ChevronRight size={12} />
                  COMMIT HISTORY ({commits.length})
                </button>
              )}
              {!showBranches && (
                <button
                  onClick={() => setShowBranches(true)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 0',
                  }}
                >
                  <ChevronRight size={12} />
                  LOCAL BRANCHES ({branches.length})
                </button>
              )}
            </div>
          )}
        </>
      )}

      {confirmAction && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 130,
          }}
        >
          <div
            style={{
              width: 340,
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {confirmAction.kind === 'checkout' ? 'Checkout Commit?' : 'Delete Branch?'}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {confirmAction.kind === 'checkout'
                ? `Checkout ${confirmAction.label}? This will put your repo in detached HEAD state.`
                : `Are you sure you want to delete branch "${confirmAction.name}"?`}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setConfirmAction(null)}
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
                onClick={async () => {
                  if (confirmAction.kind === 'checkout') {
                    await postGit('/api/git/checkout', { ref: confirmAction.ref });
                  } else {
                    await postGit('/api/git/branch/delete', { name: confirmAction.name });
                  }
                  setConfirmAction(null);
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: 'none',
                  background: confirmAction.kind === 'delete-branch' ? 'var(--danger)' : 'var(--accent-blue)',
                  color: confirmAction.kind === 'delete-branch' ? '#ffffff' : '#0b0f14',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {confirmAction.kind === 'checkout' ? 'Checkout' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {renameModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 130,
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await postGit('/api/git/branch/rename', renameModal);
              setRenameModal(null);
            }}
            style={{
              width: 340,
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600 }}>Rename Branch</div>
            <input
              autoFocus
              value={renameModal.newName}
              onChange={(e) => setRenameModal({ ...renameModal, newName: e.target.value })}
              style={{
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg-root)',
                color: 'var(--text-primary)',
                fontSize: 13,
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => setRenameModal(null)}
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
                type="submit"
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: 'none',
                  background: 'var(--accent)',
                  color: '#0b0f14',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Rename
              </button>
            </div>
          </form>
        </div>
      )}

      {diffModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            style={{
              width: 800,
              height: '85vh',
              minWidth: 360,
              minHeight: 300,
              maxWidth: '95vw',
              maxHeight: '95vh',
              resize: 'both',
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
        </div>
      )}
    </div>
  );
}
