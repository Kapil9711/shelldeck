'use client';

import { useEffect, useState } from 'react';
import { Check, Database, FolderTree, KeyRound, LoaderCircle, Monitor, Plus, Terminal, X } from 'lucide-react';
import { saveMongoWorkspace } from './mongoWorkspaceClient';

export interface WorkspaceTab {
  id: string;
  title: string;
}

interface TopBarProps {
  token: string;
  tabs: WorkspaceTab[];
  activeTabId: string;
  connectionLabel: string;
  isSsh: boolean;
  showFiles: boolean;
  onSelectTab: (id: string) => void;
  onNewTab: () => void;
  onRenameTab: (id: string, title: string) => void;
  onCloseTab: (id: string) => void;
  onReorderTabs?: (fromId: string, toId: string) => void;
  onToggleFiles: () => void;
  onOpenSsh: () => void;
  onResetLocal: () => void;
}

export function TopBar({
  token,
  tabs,
  activeTabId,
  connectionLabel,
  isSsh,
  showFiles,
  onSelectTab,
  onNewTab,
  onRenameTab,
  onCloseTab,
  onReorderTabs,
  onToggleFiles,
  onOpenSsh,
  onResetLocal,
}: TopBarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);

  const commitRename = () => {
    if (editingId && draftTitle.trim()) {
      onRenameTab(editingId, draftTitle.trim());
    }
    setEditingId(null);
  };
  return (
    <header
      style={{
        height: 36,
        background: 'var(--bg-panel)',
        borderBottom: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 10px',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, overflow: 'hidden' }}>
        <Terminal size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
        <span style={{ fontWeight: 600, fontSize: 13, letterSpacing: 0.3, flexShrink: 0 }}>ShellDeck</span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 8, flex: 1, minWidth: 0, overflowX: 'auto' }}>
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                draggable={editingId !== tab.id}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', tab.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = e.dataTransfer.getData('text/plain');
                  if (fromId && fromId !== tab.id) {
                    onReorderTabs?.(fromId, tab.id);
                  }
                }}
                onClick={() => onSelectTab(tab.id)}
                onDoubleClick={() => {
                  setEditingId(tab.id);
                  setDraftTitle(tab.title);
                }}
                title="Double-click to rename"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 6,
                  fontSize: 11.5,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  flexShrink: 0,
                  background: active ? 'rgba(88, 166, 255, 0.16)' : 'var(--bg-elevated)',
                  border: `1px solid ${active ? 'var(--accent-blue)' : 'var(--border)'}`,
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {editingId === tab.id ? (
                  <input
                    autoFocus
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      width: 80,
                      background: 'var(--bg-root)',
                      border: '1px solid var(--accent-blue)',
                      borderRadius: 4,
                      color: 'var(--text-primary)',
                      fontSize: 12,
                      padding: '1px 4px',
                      outline: 'none',
                    }}
                  />
                ) : (
                  <span>{tab.title}</span>
                )}
                {tabs.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmCloseId(tab.id);
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      display: 'flex',
                      padding: 0,
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            onClick={onNewTab}
            title="New full-screen terminal tab"
            style={{
              background: 'transparent',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              borderRadius: 6,
              padding: 4,
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <Plus size={13} />
          </button>
        </div>

        <span
          style={{
            fontSize: 11.5,
            padding: '2px 8px',
            borderRadius: 6,
            background: isSsh ? 'rgba(88, 166, 255, 0.14)' : 'rgba(63, 185, 80, 0.14)',
            color: isSsh ? 'var(--accent-blue)' : 'var(--accent)',
            border: `1px solid ${isSsh ? 'rgba(88, 166, 255, 0.3)' : 'rgba(63, 185, 80, 0.3)'}`,
          }}
        >
          {connectionLabel}
        </span>

        {isSsh && (
          <button
            onClick={onResetLocal}
            style={{
              background: 'transparent',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              borderRadius: 6,
              padding: '3px 8px',
              fontSize: 11,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Monitor size={12} /> Local
          </button>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <SaveWorkspaceButton token={token} />
        <button
          onClick={onOpenSsh}
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            borderRadius: 6,
            padding: '5px 10px',
            fontSize: 12,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <KeyRound size={13} color="var(--accent-blue)" /> SSH Quick Connect
        </button>

        <button
          onClick={onToggleFiles}
          style={{
            background: showFiles ? 'var(--bg-hover)' : 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            borderRadius: 6,
            padding: '5px 10px',
            fontSize: 12,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <FolderTree size={13} color="var(--accent)" /> Files
        </button>
      </div>

      {confirmCloseId && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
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
            <div style={{ fontSize: 14, fontWeight: 600 }}>Close Tab?</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Are you sure you want to close{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {tabs.find((t) => t.id === confirmCloseId)?.title}
              </strong>
              ?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setConfirmCloseId(null)}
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
                onClick={() => {
                  onCloseTab(confirmCloseId);
                  setConfirmCloseId(null);
                }}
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
                Close Tab
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

/** Saves the same workspace snapshot as the MongoDB Settings panel. */
function SaveWorkspaceButton({ token }: { token: string }) {
  const [state, setState] = useState<{ phase: 'idle' | 'saving' | 'saved' | 'error'; message?: string }>({ phase: 'idle' });
  useEffect(() => {
    if (state.phase !== 'saved' && state.phase !== 'error') return;
    const timer = setTimeout(() => setState({ phase: 'idle' }), 4500);
    return () => clearTimeout(timer);
  }, [state]);

  async function save() {
    setState({ phase: 'saving' });
    try {
      await saveMongoWorkspace(token);
      setState({ phase: 'saved', message: 'Workspace saved to MongoDB.' });
    } catch (error) {
      setState({ phase: 'error', message: error instanceof Error ? error.message : 'Could not save workspace.' });
    }
  }

  return (
    <div style={{ position: 'relative', display: 'flex' }}>
      <button
        type="button"
        title="Save state to MongoDB"
        aria-label="Save state to MongoDB"
        disabled={!token || state.phase === 'saving'}
        aria-busy={state.phase === 'saving'}
        onClick={() => void save()}
        style={{
          display: 'grid', placeItems: 'center', padding: 5, borderRadius: 6,
          border: '1px solid var(--border)', background: 'var(--bg-elevated)',
          color: state.phase === 'saved' ? 'var(--accent)' : 'var(--text-muted)', cursor: 'pointer',
        }}
      >
        {state.phase === 'saving' ? <LoaderCircle size={14} /> : state.phase === 'saved' ? <Check size={14} /> : <Database size={14} />}
      </button>
      {state.message && (
        <span
          role={state.phase === 'error' ? 'alert' : 'status'}
          style={{
            position: 'absolute', zIndex: 145, top: 'calc(100% + 6px)', right: 0,
            width: 'max-content', maxWidth: 'min(240px, 70vw)', padding: '7px 9px',
            background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6,
            color: state.phase === 'error' ? 'var(--danger)' : 'var(--text-primary)', fontSize: 12,
          }}
        >
          {state.message}
        </span>
      )}
    </div>
  );
}
