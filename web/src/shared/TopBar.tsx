'use client';

import { useState } from 'react';
import { FolderTree, KeyRound, Monitor, Plus, Terminal, X } from 'lucide-react';

export interface WorkspaceTab {
  id: string;
  title: string;
}

interface TopBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  connectionLabel: string;
  isSsh: boolean;
  showFiles: boolean;
  onSelectTab: (id: string) => void;
  onNewTab: () => void;
  onRenameTab: (id: string, title: string) => void;
  onCloseTab: (id: string) => void;
  onToggleFiles: () => void;
  onOpenSsh: () => void;
  onResetLocal: () => void;
}

export function TopBar({
  tabs,
  activeTabId,
  connectionLabel,
  isSsh,
  showFiles,
  onSelectTab,
  onNewTab,
  onRenameTab,
  onCloseTab,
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
                  padding: '2px 8px',
                  borderRadius: 5,
                  fontSize: 11.5,
                  cursor: 'pointer',
                  flexShrink: 0,
                  background: active ? 'var(--bg-elevated)' : 'transparent',
                  border: `1px solid ${active ? 'var(--border)' : 'transparent'}`,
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
