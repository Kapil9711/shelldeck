'use client';

import { useState } from 'react';
import { KeyRound, Layers, Lock, Plus, X } from 'lucide-react';

export interface WorkspaceSummary {
  id: string;
  name: string;
  hasPassword: boolean;
}

interface WorkspaceModalProps {
  open: boolean;
  isFirstTime?: boolean;
  workspaces: WorkspaceSummary[];
  activeId: string;
  onClose: () => void;
  onCreate: (name: string, password?: string) => void;
  onSelect: (id: string, passwordAttempt?: string) => boolean;
  onUpdatePassword: (id: string, oldPassword: string, newPassword: string) => boolean;
}

export function WorkspaceModal({
  open,
  isFirstTime = false,
  workspaces,
  activeId,
  onClose,
  onCreate,
  onSelect,
  onUpdatePassword,
}: WorkspaceModalProps) {
  const [newName, setNewName] = useState(isFirstTime ? 'workspace1' : '');
  const [newPassword, setNewPassword] = useState('');
  const [unlockTarget, setUnlockTarget] = useState<WorkspaceSummary | null>(null);
  const [unlockPass, setUnlockPass] = useState('');
  const [passTarget, setPassTarget] = useState<WorkspaceSummary | null>(null);
  const [oldPass, setOldPass] = useState('');
  const [updatedPass, setUpdatedPass] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim() || 'workspace1';
    onCreate(trimmed, newPassword.trim() || undefined);
    setNewName('');
    setNewPassword('');
    onClose();
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    const ok = onSelect(unlockTarget.id, unlockPass);
    if (!ok) {
      setError('Incorrect password');
      return;
    }
    setUnlockTarget(null);
    setUnlockPass('');
    setError('');
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 150,
        background: 'rgba(5, 8, 12, 0.65)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: 400,
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14 }}>
            <Layers size={15} color="var(--accent)" /> {isFirstTime ? 'Create Workspace' : 'Workspaces'}
          </div>
          {!isFirstTime && (
            <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          )}
        </div>

        {passTarget ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const ok = onUpdatePassword(passTarget.id, oldPass, updatedPass);
              if (!ok) {
                setError('Incorrect previous password');
                return;
              }
              setPassTarget(null);
              setOldPass('');
              setUpdatedPass('');
              setError('');
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Update password for <strong style={{ color: 'var(--text-primary)' }}>{passTarget.name}</strong>
            </div>
            {passTarget.hasPassword && (
              <input
                autoFocus
                type="password"
                value={oldPass}
                onChange={(e) => setOldPass(e.target.value)}
                placeholder="Previous password"
                style={{
                  padding: '7px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-root)',
                  color: 'var(--text-primary)',
                  fontSize: 13,
                }}
              />
            )}
            <input
              autoFocus={!passTarget.hasPassword}
              type="password"
              value={updatedPass}
              onChange={(e) => setUpdatedPass(e.target.value)}
              placeholder="New password (leave empty to remove)"
              style={{
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg-root)',
                color: 'var(--text-primary)',
                fontSize: 13,
              }}
            />
            {error && <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setPassTarget(null);
                  setError('');
                }}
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
                Back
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
                Update
              </button>
            </div>
          </form>
        ) : unlockTarget ? (
          <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Enter password for <strong style={{ color: 'var(--text-primary)' }}>{unlockTarget.name}</strong>:
            </div>
            <input
              autoFocus
              type="password"
              value={unlockPass}
              onChange={(e) => setUnlockPass(e.target.value)}
              placeholder="Workspace password"
              style={{
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg-root)',
                color: 'var(--text-primary)',
                fontSize: 13,
              }}
            />
            {error && <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setUnlockTarget(null);
                  setError('');
                }}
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
                Back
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
                Unlock
              </button>
            </div>
          </form>
        ) : (
          <>
            {workspaces.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 180, overflowY: 'auto' }}>
                {workspaces.map((w) => (
                  <button
                    key={w.id}
                    onClick={() => {
                      if (w.id === activeId) {
                        onClose();
                        return;
                      }
                      if (w.hasPassword) {
                        setUnlockTarget(w);
                        setError('');
                      } else {
                        onSelect(w.id);
                        onClose();
                      }
                    }}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 6,
                      border: `1px solid ${w.id === activeId ? 'var(--accent)' : 'var(--border)'}`,
                      background: w.id === activeId ? 'var(--bg-hover)' : 'var(--bg-root)',
                      color: 'var(--text-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ fontWeight: w.id === activeId ? 600 : 400 }}>{w.name}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {w.hasPassword && <Lock size={12} color="var(--text-muted)" />}
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setPassTarget(w);
                          setOldPass('');
                          setUpdatedPass('');
                          setError('');
                        }}
                        title="Update password"
                        style={{ display: 'flex', color: 'var(--accent-blue)' }}
                      >
                        <KeyRound size={12} />
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: workspaces.length > 0 ? '1px solid var(--border)' : 'none', paddingTop: workspaces.length > 0 ? 10 : 0 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>NEW WORKSPACE</div>
              <input
                placeholder="Workspace name (e.g. workspace1)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                style={{
                  padding: '7px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-root)',
                  color: 'var(--text-primary)',
                  fontSize: 12.5,
                }}
              />
              <input
                type="password"
                placeholder="Optional password (e.g. home password)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                style={{
                  padding: '7px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-root)',
                  color: 'var(--text-primary)',
                  fontSize: 12.5,
                }}
              />
              <button
                type="submit"
                style={{
                  padding: '7px 12px',
                  borderRadius: 6,
                  border: 'none',
                  background: 'var(--accent)',
                  color: '#0b0f14',
                  fontWeight: 600,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <Plus size={14} /> Create & Switch
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
