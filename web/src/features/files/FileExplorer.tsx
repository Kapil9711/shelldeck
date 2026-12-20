'use client';

import { useEffect, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FilePlus,
  FileText,
  FolderPlus,
} from 'lucide-react';

function getFileIcon(name: string, isDirectory: boolean) {
  if (isDirectory) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="#58a6ff" style={{ flexShrink: 0 }}>
        <path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
      </svg>
    );
  }
  const lower = name.toLowerCase();
  const badge = (label: string, bg: string, fg = '#0b0f14') => (
    <span
      style={{
        width: 16,
        height: 16,
        borderRadius: 3,
        background: bg,
        color: fg,
        fontSize: 8.5,
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        letterSpacing: -0.3,
      }}
    >
      {label}
    </span>
  );

  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return badge('TS', '#3178c6', '#ffffff');
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return badge('JS', '#f7df1e');
  if (lower.endsWith('.json')) return badge('{}', '#cbcb41');
  if (lower.endsWith('.md')) return badge('MD', '#519aba', '#ffffff');
  if (lower.endsWith('.css')) return badge('#', '#42a5f5', '#ffffff');
  if (lower.endsWith('.html')) return badge('<>', '#e34c26', '#ffffff');
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.svg') || lower.endsWith('.webp')) {
    return badge('IMG', '#a371f7', '#ffffff');
  }
  if (lower.endsWith('.pem') || lower.endsWith('.key') || lower.endsWith('.env')) {
    return badge('KEY', '#f0883e');
  }
  if (lower.endsWith('.sh') || lower.endsWith('.zsh')) return badge('SH', '#3fb950');
  return <FileText size={15} color="#8b949e" style={{ flexShrink: 0 }} />;
}

export interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

interface FileExplorerProps {
  token: string;
  sshId: string | null;
  initialPath?: string;
  mode?: 'browser' | 'tree';
  onSelectFile: (filePath: string) => void;
  onPathChange?: (path: string) => void;
}

export function FileExplorer({
  token,
  sshId,
  initialPath,
  mode = 'browser',
  onSelectFile,
  onPathChange,
}: FileExplorerProps) {
  const [currentPath, setCurrentPath] = useState<string>('');
  const [parentPath, setParentPath] = useState<string>('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [expanded, setExpanded] = useState<Record<string, FileEntry[]>>({});
  const [error, setError] = useState<string>('');
  const [creating, setCreating] = useState<{ isDirectory: boolean; name: string } | null>(null);
  const [showHidden, setShowHidden] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('shelldeck:showHidden') === 'true';
  });

  const toggleHidden = () => {
    setShowHidden((prev) => {
      const next = !prev;
      localStorage.setItem('shelldeck:showHidden', String(next));
      return next;
    });
  };

  const loadDir = async (target?: string) => {
    try {
      setError('');
      const params = new URLSearchParams({ token });
      if (target) params.set('path', target);
      if (sshId) params.set('sshId', sshId);
      const res = await fetch(`/api/files?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load directory');
      setCurrentPath(data.path);
      setParentPath(data.parent);
      setEntries(data.entries);
      onPathChange?.(data.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error loading files');
    }
  };

  useEffect(() => {
    if (token) {
      setExpanded({});
      loadDir(mode === 'tree' ? initialPath : initialPath || (sshId ? '/' : undefined));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, sshId, initialPath, mode]);

  const toggleTreeFolder = async (folderPath: string) => {
    if (expanded[folderPath]) {
      setExpanded((prev) => {
        const next = { ...prev };
        delete next[folderPath];
        return next;
      });
      return;
    }
    const params = new URLSearchParams({ token, path: folderPath });
    if (sshId) params.set('sshId', sshId);
    const res = await fetch(`/api/files?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setExpanded((prev) => ({ ...prev, [folderPath]: data.entries }));
    }
  };

  const DIMMED_NAMES = new Set([
    'node_modules',
    '.next',
    '.git',
    'dist',
    'out',
    'build',
    'coverage',
    '.cache',
  ]);

  const renderTreeEntries = (list: FileEntry[], depth = 0): React.ReactNode =>
    list
      .filter((entry) => showHidden || !entry.name.startsWith('.'))
      .map((entry) => {
        const isOpen = Boolean(expanded[entry.path]);
        const isDimmed = DIMMED_NAMES.has(entry.name);
        return (
          <div key={entry.path}>
            <button
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', entry.path);
              }}
              onClick={() => (entry.isDirectory ? toggleTreeFolder(entry.path) : onSelectFile(entry.path))}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-primary)',
                opacity: isDimmed ? 0.48 : 1,
                padding: '4px 8px',
                borderRadius: 5,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              {entry.isDirectory ? (
                isOpen ? <ChevronDown size={12} color="var(--text-muted)" /> : <ChevronRight size={12} color="var(--text-muted)" />
              ) : (
                <span style={{ width: 12, flexShrink: 0 }} />
              )}
              {getFileIcon(entry.name, entry.isDirectory)}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {entry.name}
              </span>
            </button>
            {entry.isDirectory && isOpen && (
              <div style={{ borderLeft: '1px solid rgba(139, 148, 158, 0.18)', marginLeft: 12 }}>
                {renderTreeEntries(expanded[entry.path], depth + 1)}
              </div>
            )}
          </div>
        );
      });

  return (
    <div
      style={{
        width: '100%',
        background: 'var(--bg-panel)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      <div
        style={{
          padding: '8px 10px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 12,
          color: 'var(--text-muted)',
        }}
      >
        {mode === 'browser' && (
          <button
            onClick={() => loadDir(parentPath)}
            title="Up one level"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              color: 'var(--text-primary)',
              borderRadius: 4,
              padding: 4,
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <ArrowUp size={12} />
          </button>
        )}
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {currentPath || '~'}
        </span>
        <button
          onClick={() => setCreating({ isDirectory: false, name: '' })}
          title="New File"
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
          <FilePlus size={12} />
        </button>
        <button
          onClick={() => setCreating({ isDirectory: true, name: '' })}
          title="New Folder"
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
          <FolderPlus size={12} />
        </button>
        <button
          onClick={toggleHidden}
          title={showHidden ? 'Hide dotfiles' : 'Show hidden files'}
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: showHidden ? 'var(--accent)' : 'var(--text-muted)',
            borderRadius: 4,
            padding: 4,
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          {showHidden ? <Eye size={12} /> : <EyeOff size={12} />}
        </button>
      </div>

      {creating && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!creating.name.trim()) return;
            const res = await fetch(`/api/files/create?token=${encodeURIComponent(token)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                parentPath: currentPath,
                name: creating.name.trim(),
                isDirectory: creating.isDirectory,
                sshId: sshId || undefined,
              }),
            });
            if (res.ok) {
              setCreating(null);
              loadDir(currentPath);
            }
          }}
          style={{ padding: '6px 8px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 6 }}
        >
          <input
            autoFocus
            placeholder={creating.isDirectory ? 'Folder name...' : 'File name...'}
            value={creating.name}
            onChange={(e) => setCreating({ ...creating, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCreating(null);
            }}
            style={{
              flex: 1,
              padding: '4px 6px',
              borderRadius: 4,
              border: '1px solid var(--accent-blue)',
              background: 'var(--bg-root)',
              color: 'var(--text-primary)',
              fontSize: 12,
              outline: 'none',
            }}
          />
        </form>
      )}

      {error && (
        <div style={{ padding: 10, fontSize: 12, color: 'var(--danger)' }}>{error}</div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
        {mode === 'tree'
          ? renderTreeEntries(entries)
          : entries
              .filter((entry) => showHidden || !entry.name.startsWith('.'))
              .map((entry) => (
          <button
            key={entry.path}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', entry.path);
            }}
            onClick={() => (entry.isDirectory ? loadDir(entry.path) : onSelectFile(entry.path))}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              padding: '6px 8px',
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              cursor: 'pointer',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            {getFileIcon(entry.name, entry.isDirectory)}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {entry.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
