'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FilePlus,
  FolderPlus,
  RotateCw,
  Search,
  Shield,
} from 'lucide-react';
import { getFileIcon } from './fileIcons';
import { ConfirmMoveDialog, ConfirmTrashDialog, FileActionsMenu, FindFileDialog, FolderPasteMenu, RenameFileDialog, relativeFilePath } from './FileExplorerActions';

const DRAG_FILE_MIME = 'application/x-shelldeck-file';
let copiedFileEntry: FileEntry | null = null;

function parentDir(filePath: string) {
  const trimmed = filePath.replace(/[\\/]+$/, '');
  const idx = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return idx > 0 ? trimmed.slice(0, idx) : '/';
}

function notifyFilesChanged() {
  window.dispatchEvent(new CustomEvent('shelldeck:files-changed'));
}
import { useExplorerPreferences } from './explorerPreferences';
import { refreshExpandedFolders } from './refreshExpandedFolders.mjs';

const AUTO_REFRESH_MS = 3000;

interface DirectoryListing {
  path: string;
  parent: string;
  entries: FileEntry[];
  code?: string;
  error?: string;
}

/** Fetches a directory listing from the local or SSH file API. */
async function requestDirectory(token: string, sshId: string | null, target?: string, sudo = false, signal?: AbortSignal) {
  const params = new URLSearchParams({ token });
  if (target) params.set('path', target);
  if (sshId) {
    params.set('sshId', sshId);
    if (sudo) params.set('sudo', 'true');
  }
  const response = await fetch(`/api/files?${params.toString()}`, { signal, cache: 'no-store' });
  const data: DirectoryListing = await response.json();
  return { response, data };
}

export interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  modifiedAt?: number | null;
}

interface FileExplorerProps {
  token: string;
  sshId: string | null;
  initialPath?: string;
  activeFilePath?: string;
  mode?: 'browser' | 'tree';
  active?: boolean;
  findRequested?: boolean;
  onFindHandled?: () => void;
  onSelectFile: (filePath: string, sudo: boolean, currentPath: string) => void | Promise<void>;
  onPathChange?: (path: string) => void;
  onFocus?: () => void;
}

/** Browses a local or SFTP folder and delegates file opening to the workspace preview. */
export function FileExplorer({
  token,
  sshId,
  initialPath,
  activeFilePath,
  mode = 'browser',
  active = true,
  findRequested,
  onFindHandled,
  onSelectFile,
  onPathChange,
  onFocus,
}: FileExplorerProps) {
  const [currentPath, setCurrentPath] = useState<string>('');
  const [parentPath, setParentPath] = useState<string>('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [expanded, setExpanded] = useState<Record<string, FileEntry[]>>({});
  const [error, setError] = useState<string>('');
  const [creating, setCreating] = useState<{ isDirectory: boolean; name: string } | null>(null);
  const [sort, setSort] = useState<string>('name');
  const { showHidden, toggleHidden } = useExplorerPreferences();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [renameEntry, setRenameEntry] = useState<FileEntry | null>(null);
  const [folderMenu, setFolderMenu] = useState<{ x: number; y: number } | null>(null);
  const [pendingMove, setPendingMove] = useState<{ entry: FileEntry; targetDir: string } | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState('');
  const [pendingTrash, setPendingTrash] = useState<FileEntry | null>(null);
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [menu, setMenu] = useState<{ entry: FileEntry; x: number; y: number; anchor: HTMLButtonElement } | null>(null);
  const [useSudo, setUseSudo] = useState(false);
  const [sudoPrompt, setSudoPrompt] = useState<{ password: string; error: string; retry: () => Promise<void> } | null>(null);
  const navigationRequest = useRef<AbortController | null>(null);
  const refreshRequest = useRef<AbortController | null>(null);
  const activeFileElRef = useRef<HTMLButtonElement | null>(null);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const refreshPaused = Boolean(creating || renameEntry || sudoPrompt || pendingMove || pendingTrash);
  const dismissMenu = useCallback(() => setMenu(null), []);

  const loadDir = async (target?: string, sudoOverride?: boolean) => {
    const activeSudo = sudoOverride ?? useSudo;
    navigationRequest.current?.abort();
    refreshRequest.current?.abort();
    const request = new AbortController();
    navigationRequest.current = request;
    try {
      setError('');
      const { response, data } = await requestDirectory(token, sshId, target, activeSudo, request.signal);
      if (request.signal.aborted) return;
      if (response.status === 403 && data.code === 'SUDO_PASSWORD_REQUIRED') {
        setSudoPrompt({ password: '', error: '', retry: () => loadDir(target, activeSudo) });
        return;
      }
      if (!response.ok) throw new Error(data.error || 'Failed to load directory');
      setCurrentPath(data.path);
      setParentPath(data.parent);
      setEntries(data.entries);
      onPathChange?.(data.path);
    } catch (err) {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Error loading files');
    } finally {
      if (navigationRequest.current === request) navigationRequest.current = null;
    }
  };

  useEffect(() => {
    if (token) {
      setCurrentPath('');
      setExpanded({});
      setMenu(null);
      setSearchOpen(false);
      setRenameEntry(null);
      setUseSudo(false);
      setSudoPrompt(null);
      loadDir(mode === 'tree' ? initialPath : initialPath || (sshId ? '/' : undefined), false);
    }
    return () => navigationRequest.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, sshId, initialPath, mode]);

  useEffect(() => {
    if (!active || !token || !currentPath || refreshPaused) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    const refresh = async () => {
      if (document.visibilityState === 'visible' && !navigationRequest.current) {
        const request = new AbortController();
        refreshRequest.current = request;
        try {
          const list = async (path: string) => {
            const { response, data } = await requestDirectory(token, sshId, path, useSudo, request.signal);
            return response.ok ? data.entries : undefined;
          };
          const latest = await list(currentPath);
          if (latest && !request.signal.aborted) {
            setEntries(latest);
            const folders = await refreshExpandedFolders(latest, expanded, list, request.signal);
            if (!request.signal.aborted && Object.keys(folders).length) {
              setExpanded((previous) => ({ ...previous, ...folders }));
            }
          }
        } catch {
          // Keep the last successful listing and retry on the next refresh.
        } finally {
          if (refreshRequest.current === request) refreshRequest.current = null;
        }
      }
      if (!stopped) timer = setTimeout(refresh, AUTO_REFRESH_MS);
    };
    timer = setTimeout(refresh, AUTO_REFRESH_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      refreshRequest.current?.abort();
    };
  }, [active, token, sshId, currentPath, useSudo, expanded, refreshPaused]);

  useEffect(() => {
    if (!findRequested || !currentPath || !token) return;
    setMenu(null);
    setSearchOpen(true);
    onFindHandled?.();
  }, [findRequested, currentPath, token, onFindHandled]);

  useEffect(() => {
    if (mode !== 'tree' || !token || !currentPath || !activeFilePath) return;
    const prefix = currentPath.endsWith('/') ? currentPath : `${currentPath}/`;
    if (!activeFilePath.startsWith(prefix)) return;
    const relative = activeFilePath.slice(prefix.length);
    const parts = relative.split('/').filter(Boolean);
    const ancestors: string[] = [];
    let cursor = currentPath.replace(/\/+$/, '');
    for (let i = 0; i < parts.length - 1; i++) {
      cursor = `${cursor}/${parts[i]}`;
      ancestors.push(cursor);
    }
    const missing = ancestors.filter((dir) => !expandedRef.current[dir]);
    if (!missing.length) {
      activeFileElRef.current?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const request = new AbortController();
    (async () => {
      const loaded: Record<string, FileEntry[]> = {};
      await Promise.all(missing.map(async (dir) => {
        try {
          const { response, data } = await requestDirectory(token, sshId, dir, useSudo, request.signal);
          if (response.ok && Array.isArray(data.entries)) {
            loaded[dir] = data.entries;
          }
        } catch {
          // Ignore aborted or unreadable ancestor folders.
        }
      }));
      if (request.signal.aborted || !Object.keys(loaded).length) return;
      setExpanded((prev) => ({ ...prev, ...loaded }));
      window.requestAnimationFrame(() => {
        activeFileElRef.current?.scrollIntoView({ block: 'nearest' });
      });
    })();
    return () => request.abort();
  }, [mode, token, sshId, currentPath, activeFilePath, useSudo]);

  function visibleEntries(list: FileEntry[]) {
    return list.filter((entry) => showHidden || !entry.name.startsWith('.')).sort((a, b) => {
      const byName = a.name.localeCompare(b.name, undefined, { numeric: true });
      if (sort === 'newest' || sort === 'oldest') {
        if (a.modifiedAt == null) return b.modifiedAt == null ? byName : 1;
        if (b.modifiedAt == null) return -1;
        return (sort === 'newest' ? b.modifiedAt - a.modifiedAt : a.modifiedAt - b.modifiedAt) || byName;
      }
      return Number(b.isDirectory) - Number(a.isDirectory) || (sort === 'name-desc' ? -byName : byName);
    });
  }

  function openActions(event: MouseEvent<HTMLButtonElement>, entry: FileEntry) {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    setMenu({ entry, x: event.clientX || bounds.left, y: event.clientY || bounds.bottom, anchor: event.currentTarget });
  }

  async function openFile(filePath: string) {
    try {
      setError('');
      await onSelectFile(filePath, useSudo, currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the file.');
    }
  }

  async function rename(entry: FileEntry, name: string) {
    const response = await fetch(`/api/files/rename?${new URLSearchParams({ token })}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: entry.path, name, sshId }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not rename the item.');
    const update = (list: FileEntry[]) => list.map((item) =>
      item.path === entry.path ? { ...item, name, path: result.path } : item
    );
    setEntries(update);
    setExpanded((previous) => Object.fromEntries(
      Object.entries(previous)
        .filter(([folder]) => folder !== entry.path && relativeFilePath(folder, entry.path) === folder)
        .map(([folder, list]) => [folder, update(list)])
    ));
  }

  const toggleTreeFolder = async (folderPath: string) => {
    if (expanded[folderPath]) {
      setExpanded((prev) => {
        const next = { ...prev };
        delete next[folderPath];
        return next;
      });
      return;
    }
    const { response, data } = await requestDirectory(token, sshId, folderPath, useSudo);
    if (response.ok) setExpanded((prev) => ({ ...prev, [folderPath]: data.entries }));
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

  useEffect(() => {
    if (!token || !currentPath) return;
    const onFilesChanged = () => { void loadDir(currentPath, useSudo); };
    window.addEventListener('shelldeck:files-changed', onFilesChanged);
    return () => window.removeEventListener('shelldeck:files-changed', onFilesChanged);
  }, [token, currentPath, useSudo]);

  const pasteInto = async (targetDir: string) => {
    if (!copiedFileEntry || sshId) return;
    try {
      const res = await fetch(`/api/files/copy?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourcePath: copiedFileEntry.path, targetDir }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Could not paste item.');
      }
      notifyFilesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not paste item.');
    }
  };

  const pasteFromFinder = async (targetDir: string) => {
    if (sshId) return;
    try {
      const clipRes = await fetch(`/api/files/clipboard?token=${encodeURIComponent(token)}`);
      const clipData = await clipRes.json().catch(() => null);
      const paths: string[] = Array.isArray(clipData?.paths) ? clipData.paths : [];
      if (!paths.length) {
        setError('No file found on the Finder clipboard.');
        return;
      }
      for (const sourcePath of paths) {
        const res = await fetch(`/api/files/copy?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourcePath, targetDir }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || 'Could not paste from Finder.');
        }
      }
      notifyFilesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not paste from Finder.');
    }
  };

  const pasteFromClipboardOrMemory = async (targetDir: string) => {
    if (sshId || !targetDir) return;
    try {
      const clipRes = await fetch(`/api/files/clipboard?token=${encodeURIComponent(token)}`);
      const clipData = await clipRes.json().catch(() => null);
      const paths: string[] = Array.isArray(clipData?.paths) ? clipData.paths : [];
      if (paths.length) {
        for (const sourcePath of paths) {
          const res = await fetch(`/api/files/copy?token=${encodeURIComponent(token)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sourcePath, targetDir }),
          });
          if (!res.ok) {
            const data = await res.json().catch(() => null);
            throw new Error(data?.error || 'Could not paste item.');
          }
        }
        notifyFilesChanged();
        return;
      }
      if (copiedFileEntry) {
        await pasteInto(targetDir);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not paste item.');
    }
  };

  const confirmMove = async () => {
    if (!pendingMove || sshId) return;
    setMoving(true);
    setMoveError('');
    try {
      const res = await fetch(`/api/files/move?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourcePath: pendingMove.entry.path, targetDir: pendingMove.targetDir }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Could not move item.');
      }
      setPendingMove(null);
      notifyFilesChanged();
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Could not move item.');
    } finally {
      setMoving(false);
    }
  };

  const confirmTrash = async () => {
    if (!pendingTrash || sshId) return;
    setTrashing(true);
    setTrashError('');
    try {
      const res = await fetch(`/api/files/trash?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: pendingTrash.path }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Could not move item to Bin.');
      }
      setPendingTrash(null);
      notifyFilesChanged();
    } catch (err) {
      setTrashError(err instanceof Error ? err.message : 'Could not move item to Bin.');
    } finally {
      setTrashing(false);
    }
  };

  const renderTreeEntries = (list: FileEntry[], depth = 0): React.ReactNode =>
    visibleEntries(list)
      .map((entry) => {
        const isOpen = Boolean(expanded[entry.path]);
        const isActiveFile = !entry.isDirectory && activeFilePath === entry.path;
        const isDimmed = DIMMED_NAMES.has(entry.name);
        return (
          <div key={entry.path}>
            <button
              ref={isActiveFile ? activeFileElRef : undefined}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', entry.path);
                if (!sshId) {
                  e.dataTransfer.setData(DRAG_FILE_MIME, JSON.stringify({ path: entry.path, name: entry.name, isDirectory: entry.isDirectory }));
                  e.dataTransfer.effectAllowed = 'move';
                }
              }}
              onClick={() => (entry.isDirectory ? toggleTreeFolder(entry.path) : void openFile(entry.path))}
              onContextMenu={(event) => openActions(event, entry)}
              aria-current={isActiveFile ? 'true' : undefined}
              style={{
                width: '100%',
                background: isActiveFile ? 'var(--bg-hover)' : 'transparent',
                border: 'none',
                color: isActiveFile ? 'var(--accent-blue)' : 'var(--text-primary)',
                fontWeight: isActiveFile ? 600 : 400,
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
              onMouseLeave={(e) => (e.currentTarget.style.background = isActiveFile ? 'var(--bg-hover)' : 'transparent')}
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
      tabIndex={-1}
      onFocus={onFocus}
      onKeyDown={(event) => {
        if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'v') return;
        const target = event.target as HTMLElement | null;
        if (target && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
          return;
        }
        if (sshId || !currentPath || refreshPaused) return;
        event.preventDefault();
        event.stopPropagation();
        void pasteFromClipboardOrMemory(currentPath);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        if (!sshId && (event.target === event.currentTarget || event.target === listRef.current)) {
          dismissMenu();
          setFolderMenu({ x: event.clientX, y: event.clientY });
        }
      }}
      onDragOver={(event) => {
        if (!sshId && event.dataTransfer.types.includes(DRAG_FILE_MIME)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDragOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={(event) => {
        setDragOver(false);
        if (sshId) return;
        const raw = event.dataTransfer.getData(DRAG_FILE_MIME);
        if (!raw) return;
        event.preventDefault();
        event.stopPropagation();
        try {
          const entry = JSON.parse(raw) as FileEntry;
          if (!entry?.path || !currentPath || parentDir(entry.path) === currentPath) return;
          setMoveError('');
          setPendingMove({ entry, targetDir: currentPath });
        } catch {
          // Ignore malformed drag payload.
        }
      }}
      style={{
        width: '100%',
        background: 'var(--bg-panel)',
        outline: dragOver ? '2px dashed var(--accent-blue)' : undefined,
        outlineOffset: -2,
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
          flexWrap: 'wrap',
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
        <span
          title={currentPath || '~'}
          style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {currentPath ? currentPath.replace(/\/+$/, '').split('/').pop() || '/' : '~'}
        </span>
        <select
          aria-label="Sort files"
          title="Sort files"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: 4, fontSize: 11 }}
        >
          <option value="name">Name A–Z</option>
          <option value="name-desc">Name Z–A</option>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <button
          onClick={() => { setMenu(null); setSearchOpen(true); }}
          disabled={!currentPath || !token}
          aria-label="Find a file"
          title="Find a file (⌘P / Ctrl+P)"
          style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 4, padding: 4, cursor: 'pointer', display: 'flex' }}
        >
          <Search size={12} />
        </button>
        {sshId && (
          <button
            onClick={() => {
              const next = !useSudo;
              setUseSudo(next);
              loadDir(currentPath || '/', next);
            }}
            aria-label="Toggle sudo mode"
            title={useSudo ? 'Sudo mode enabled (click to disable)' : 'Open with sudo'}
            style={{
              background: useSudo ? 'rgba(248, 81, 73, 0.16)' : 'var(--bg-elevated)',
              border: `1px solid ${useSudo ? 'rgba(248, 81, 73, 0.5)' : 'var(--border)'}`,
              color: useSudo ? '#f85149' : 'var(--text-muted)',
              borderRadius: 4,
              padding: '3px 6px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
            }}
          >
            <Shield size={11} />
            sudo
          </button>
        )}
        <button
          onClick={() => {
            setMenu(null);
            setExpanded({});
            void loadDir(currentPath || (mode === 'tree' ? initialPath : undefined));
          }}
          disabled={!token}
          aria-label="Refresh files"
          title="Refresh files"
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

      <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
        {mode === 'tree'
          ? renderTreeEntries(entries)
          : visibleEntries(entries)
              .map((entry) => (
          <button
            key={entry.path}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', entry.path);
            }}
            onClick={() => (entry.isDirectory ? loadDir(entry.path) : void openFile(entry.path))}
            onContextMenu={(event) => openActions(event, entry)}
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
      {menu && <FileActionsMenu
        {...menu}
        root={currentPath}
        token={token}
        sshId={sshId}
        hasCopiedItem={Boolean(copiedFileEntry)}
        onCopyItem={() => { copiedFileEntry = menu.entry; }}
        onPaste={() => void pasteInto(menu.entry.isDirectory ? menu.entry.path : parentDir(menu.entry.path))}
        onPasteFromFinder={() => void pasteFromFinder(menu.entry.isDirectory ? menu.entry.path : parentDir(menu.entry.path))}
        onClose={() => { dismissMenu(); menu.anchor.focus(); }}
        onRename={() => { setRenameEntry(menu.entry); dismissMenu(); }}
        onTrash={() => { setTrashError(''); setPendingTrash(menu.entry); }}
        onError={setError}
      />}
      {folderMenu && !sshId && <FolderPasteMenu
        x={folderMenu.x}
        y={folderMenu.y}
        hasCopiedItem={Boolean(copiedFileEntry)}
        onPaste={() => void pasteInto(currentPath)}
        onPasteFromFinder={() => void pasteFromFinder(currentPath)}
        onClose={() => setFolderMenu(null)}
      />}
      {pendingMove && <ConfirmMoveDialog
        name={pendingMove.entry.name}
        targetDir={pendingMove.targetDir}
        moving={moving}
        error={moveError}
        onConfirm={() => void confirmMove()}
        onClose={() => { if (!moving) { setPendingMove(null); setMoveError(''); } }}
      />}
      {pendingTrash && <ConfirmTrashDialog
        name={pendingTrash.name}
        deleting={trashing}
        error={trashError}
        onConfirm={() => void confirmTrash()}
        onClose={() => { if (!trashing) { setPendingTrash(null); setTrashError(''); } }}
      />}
      {renameEntry && <RenameFileDialog
        entry={renameEntry}
        onRename={(name) => rename(renameEntry, name)}
        onClose={() => setRenameEntry(null)}
      />}
      {searchOpen && <FindFileDialog
        token={token}
        root={currentPath}
        sshId={sshId}
        showHidden={showHidden}
        onClose={() => setSearchOpen(false)}
        onOpen={(filePath) => onSelectFile(filePath, useSudo, currentPath)}
      />}
      {sudoPrompt && (
        <div
          role="dialog"
          aria-label="Sudo password required"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!sshId) return;
              const res = await fetch(`/api/ssh/sudo-password?token=${encodeURIComponent(token)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sshId, password: sudoPrompt.password }),
              });
              if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setSudoPrompt({ ...sudoPrompt, error: data.error || 'Failed to set sudo password' });
                return;
              }
              const retry = sudoPrompt.retry;
              setSudoPrompt(null);
              await retry();
            }}
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: 16,
              width: 320,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
              Sudo Password Required
            </div>
            <input
              type="password"
              autoFocus
              value={sudoPrompt.password}
              onChange={(e) => setSudoPrompt({ ...sudoPrompt, password: e.target.value, error: '' })}
              placeholder="Enter sudo password"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 4,
                padding: '6px 8px',
                color: 'var(--text-primary)',
                fontSize: 12,
              }}
            />
            {sudoPrompt.error && (
              <div style={{ fontSize: 11, color: '#f85149' }}>{sudoPrompt.error}</div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setSudoPrompt(null);
                  setUseSudo(false);
                }}
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: 4,
                  padding: '5px 10px',
                  color: 'var(--text-muted)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{
                  background: 'var(--accent-blue)',
                  border: 'none',
                  borderRadius: 4,
                  padding: '5px 10px',
                  color: '#fff',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Unlock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
