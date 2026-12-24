'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FileEntry } from './FileExplorer';
import { getFileIcon } from './fileIcons';
import styles from './FileExplorerActions.module.css';

type SearchFile = Pick<FileEntry, 'name' | 'path'>;

/** Returns an explorer-relative display or clipboard path when the item is inside the root. */
export function relativeFilePath(filePath: string, root: string) {
  const normalize = (value: string) => (/^[A-Za-z]:\\|^\\\\/.test(value) ? value.replaceAll('\\', '/') : value);
  const prefix = normalize(root).replace(/\/+$/, '') + '/';
  const normalized = normalize(filePath);
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : filePath;
}

function quotedName(name: string) {
  return '"' + name.replace(/[\\"`$]/g, '\\$&') + '"';
}

function FileDialog({ title, children, onClose, quickOpen = false }: {
  title: string; children: ReactNode; onClose: () => void; quickOpen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={quickOpen ? `${styles.dialog} ${styles.quickOpen}` : styles.dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className={styles.surface}>
        <h2 id={titleId} className={quickOpen ? styles.screenReaderTitle : undefined}>{title}</h2>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

function SearchResultLabel({ file, root, query }: { file: SearchFile; root: string; query: string }) {
  const relative = relativeFilePath(file.path, root);
  const subFolder = relative.slice(0, relative.length - file.name.length).replace(/[\\/]$/, '');
  const rootName = root.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';
  const folder = rootName ? (subFolder ? `${rootName}/${subFolder}` : rootName) : subFolder;
  const term = query.trim();
  const start = file.name.toLowerCase().indexOf(term.toLowerCase());
  const end = start + term.length;

  return (
    <>
      {getFileIcon(file.name, false)}
      <span className={styles.resultName} title={file.name}>
        {term && start >= 0 ? (
          <>{file.name.slice(0, start)}<mark>{file.name.slice(start, end)}</mark>{file.name.slice(end)}</>
        ) : file.name}
      </span>
      {folder && <span className={styles.resultFolder} title={folder}>{folder}</span>}
    </>
  );
}

function FileContextMenu({ label, x, y, onClose, children, withinDialog = false }: {
  label: string; x: number; y: number; onClose: () => void; children: ReactNode; withinDialog?: boolean;
}) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    menu.current?.querySelector('button')?.focus();
    function dismiss(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) onClose();
    }
    document.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);
  const panel = (
    <div
      ref={menu}
      className={styles.menu}
      role="menu"
      aria-label={label}
      style={{ left: Math.max(8, Math.min(x, window.innerWidth - 228)), top: Math.max(8, Math.min(y, window.innerHeight - (withinDialog ? 52 : 158))) }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === 'Tab') {
          onClose();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
        }
      }}
    >
      {children}
    </div>
  );
  // A modal makes elements outside its subtree inert, including body-level portals.
  return withinDialog ? panel : createPortal(panel, document.body);
}

/** Renders the selected item's clipboard, reveal, copy/paste, and rename actions at the context-menu position. */
export function FileActionsMenu({ entry, root, token, sshId, x, y, hasCopiedItem, onCopyItem, onPaste, onPasteFromFinder, onRename, onTrash, onClose, onError }: {
  entry: FileEntry; root: string; token: string; sshId?: string | null; x: number; y: number;
  hasCopiedItem?: boolean; onCopyItem?: () => void; onPaste?: () => void; onPasteFromFinder?: () => void;
  onRename: () => void; onTrash?: () => void; onClose: () => void; onError: (message: string) => void;
}) {
  const copy = async (value: string) => {
    onClose();
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      onError('Could not copy to the clipboard.');
    }
  };
  const reveal = async () => {
    onClose();
    try {
      const res = await fetch(`/api/files/reveal?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: entry.path, sshId: sshId || undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Could not reveal in Finder.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not reveal in Finder.');
    }
  };
  const kind = entry.isDirectory ? 'folder' : 'file';
  return (
    <FileContextMenu label={`Actions for ${entry.name}`} x={x} y={y} onClose={onClose}>
      {!sshId && onCopyItem && <button role="menuitem" onClick={() => { onClose(); onCopyItem(); }}>Copy {kind}</button>}
      {!sshId && hasCopiedItem && onPaste && <button role="menuitem" onClick={() => { onClose(); onPaste(); }}>Paste</button>}
      {!sshId && onPasteFromFinder && <button role="menuitem" onClick={() => { onClose(); onPasteFromFinder(); }}>Paste from Finder</button>}
      <button role="menuitem" onClick={() => void copy(quotedName(entry.name))}>Copy {kind} name in quotes</button>
      <button role="menuitem" onClick={() => void copy(entry.path)}>Copy absolute path</button>
      <button role="menuitem" onClick={() => void copy(relativeFilePath(entry.path, root))}>Copy relative path</button>
      {!sshId && <button role="menuitem" onClick={() => void reveal()}>Reveal in Finder</button>}
      <button role="menuitem" onClick={onRename}>Rename…</button>
      {!sshId && onTrash && <button role="menuitem" onClick={() => { onClose(); onTrash(); }} style={{ color: 'var(--danger, #f85149)' }}>Move to Bin</button>}
    </FileContextMenu>
  );
}

/** Renders paste actions when right-clicking empty space inside a local File Explorer. */
export function FolderPasteMenu({ x, y, hasCopiedItem, onPaste, onPasteFromFinder, onClose }: {
  x: number; y: number; hasCopiedItem: boolean; onPaste: () => void; onPasteFromFinder: () => void; onClose: () => void;
}) {
  return (
    <FileContextMenu label="Folder actions" x={x} y={y} onClose={onClose}>
      {hasCopiedItem && <button role="menuitem" onClick={() => { onClose(); onPaste(); }}>Paste</button>}
      <button role="menuitem" onClick={() => { onClose(); onPasteFromFinder(); }}>Paste from Finder</button>
    </FileContextMenu>
  );
}

/** Confirms moving a dragged file or folder into another directory. */
export function ConfirmMoveDialog({ name, targetDir, moving, error, onConfirm, onClose }: {
  name: string; targetDir: string; moving: boolean; error: string; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <FileDialog title="Move item" onClose={onClose}>
      <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
        Are you sure you want to move <strong>{name}</strong> to <strong>{targetDir}</strong>?
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" onClick={onClose} disabled={moving}>Cancel</button>
        <button type="button" onClick={onConfirm} disabled={moving}>{moving ? 'Moving…' : 'Move'}</button>
      </div>
    </FileDialog>
  );
}

/** Confirms moving a local file or folder to the system Bin/Trash. */
export function ConfirmTrashDialog({ name, deleting, error, onConfirm, onClose }: {
  name: string; deleting: boolean; error: string; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <FileDialog title="Move to Bin" onClose={onClose}>
      <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
        Are you sure you want to move <strong>{name}</strong> to the Bin?
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" onClick={onClose} disabled={deleting}>Cancel</button>
        <button type="button" onClick={onConfirm} disabled={deleting}>{deleting ? 'Moving…' : 'Move to Bin'}</button>
      </div>
    </FileDialog>
  );
}

/** Submits a sibling rename and keeps the dialog open when the operation fails. */
export function RenameFileDialog({ entry, onRename, onClose }: {
  entry: FileEntry; onRename: (name: string) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(entry.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await onRename(name);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename the item.');
      setBusy(false);
    }
  }
  return (
    <FileDialog title={entry.isDirectory ? 'Rename folder' : 'Rename file'} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit}>
        <label className={styles.field}>
          Name
          <input autoFocus value={name} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} disabled={busy} />
        </label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <footer className={styles.footer}>
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy || !name.trim() || name === entry.name}>{busy ? 'Renaming…' : 'Rename'}</button>
        </footer>
      </form>
    </FileDialog>
  );
}

function useFileSearch(token: string, root: string, sshId: string | null, showHidden: boolean, query: string) {
  const term = query.trim();
  const [result, setResult] = useState<{ term: string; files: SearchFile[]; limited?: boolean; error?: string }>();
  useEffect(() => {
    if (!term) {
      setResult(undefined);
      return;
    }
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ token, path: root, q: term, hidden: String(showHidden) });
      if (sshId) params.set('sshId', sshId);
      try {
        const response = await fetch(`/api/files/search?${params}`, { signal: request.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Search failed.');
        if (!request.signal.aborted) setResult({ term, files: data.files, limited: data.limited });
      } catch (err) {
        if (!request.signal.aborted) setResult({ term, files: [], error: err instanceof Error ? err.message : 'Search failed.' });
      }
    }, 180);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [token, root, sshId, showHidden, term]);
  return term && result?.term === term ? result : undefined;
}

const RECENT_FILES_LIMIT = 10;

function recentFilesKey(root: string, sshId: string | null) {
  return `shelldeck:recentFiles:${sshId || 'local'}:${root}`;
}

function loadRecentFiles(root: string, sshId: string | null): SearchFile[] {
  try {
    const raw = localStorage.getItem(recentFilesKey(root, sshId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is SearchFile => Boolean(item && typeof item.name === 'string' && typeof item.path === 'string'))
      : [];
  } catch {
    return [];
  }
}

function saveRecentFile(root: string, sshId: string | null, file: SearchFile): SearchFile[] {
  const next = [file, ...loadRecentFiles(root, sshId).filter((item) => item.path !== file.path)].slice(0, RECENT_FILES_LIMIT);
  try {
    localStorage.setItem(recentFilesKey(root, sshId), JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
  return next;
}

/** Searches the active root and opens a selected result with the supplied preview handler. */
export function FindFileDialog({ token, root, sshId, showHidden, onClose, onOpen }: {
  token: string; root: string; sshId: string | null; showHidden: boolean;
  onClose: () => void; onOpen: (path: string) => void | Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const [copied, setCopied] = useState(false);
  const [recentFiles, setRecentFiles] = useState<SearchFile[]>(() => loadRecentFiles(root, sshId));
  const [menu, setMenu] = useState<{ file: SearchFile; x: number; y: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeMenu = useCallback(() => {
    setMenu(null);
    input.current?.focus();
  }, []);
  const resultsId = useId();
  const result = useFileSearch(token, root, sshId, showHidden, query);
  const showingRecent = !query.trim();
  const files = showingRecent ? recentFiles : (result?.files ?? []);
  const selectedId = files[selected] ? `${resultsId}-${selected}` : undefined;

  useEffect(() => {
    if (selectedId) document.getElementById(selectedId)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  async function open(file: SearchFile) {
    if (opening) return;
    setOpening(true);
    setOpenError('');
    try {
      await onOpen(file.path);
      setRecentFiles(saveRecentFile(root, sshId, file));
      onClose();
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : 'Could not open the file.');
      setOpening(false);
    }
  }

  async function copyResultPath(file: SearchFile) {
    setCopied(false);
    setOpenError('');
    closeMenu();
    try {
      await navigator.clipboard.writeText(file.path);
      setCopied(true);
    } catch {
      setOpenError('Could not copy to the clipboard.');
    }
  }

  return (
    <FileDialog title="Find a file" quickOpen onClose={() => { if (!opening) onClose(); }}>
      <div className={styles.search}>
        <input
          ref={input}
          autoFocus
          aria-label="File name"
          placeholder="Search files by name"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={resultsId}
          aria-expanded={files.length > 0}
          aria-activedescendant={selectedId}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setSelected(0); setOpenError(''); setCopied(false); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setSelected((index) => Math.max(0, Math.min(files.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
            } else if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && selectedId) {
              const row = document.getElementById(selectedId)?.getBoundingClientRect();
              if (row) {
                event.preventDefault();
                setMenu({ file: files[selected], x: row.left, y: row.bottom });
              }
            } else if (event.key === 'Enter' && files[selected]) {
              event.preventDefault();
              void open(files[selected]);
            }
          }}
        />
      </div>
      <ul id={resultsId} className={styles.results} role="listbox" aria-label="Matching files">
        {files.map((file, index) => (
          <li key={file.path} id={`${resultsId}-${index}`} role="option" aria-selected={index === selected}
            onMouseEnter={() => { if (!menu) setSelected(index); }} onClick={() => void open(file)}
            onContextMenu={(event) => {
              event.preventDefault();
              setSelected(index);
              setMenu({ file, x: event.clientX, y: event.clientY });
            }}>
            <SearchResultLabel file={file} root={root} query={query} />
          </li>
        ))}
      </ul>
      {menu && (
        <FileContextMenu label={`Actions for ${menu.file.name}`} x={menu.x} y={menu.y} onClose={closeMenu} withinDialog>
          <button role="menuitem" onClick={() => void copyResultPath(menu.file)}>Copy absolute path</button>
        </FileContextMenu>
      )}
      {copied && <p className={styles.hint} role="status">Absolute path copied.</p>}
      {(openError || result?.error) && <p role="alert" className={styles.error}>{openError || result?.error}</p>}
      {query.trim() && !result && <p className={styles.hint} role="status">Searching…</p>}
      {result && !result.error && files.length === 0 && <p className={styles.hint} role="status">No matching files found.</p>}
      {result?.limited && <p className={styles.hint}>Search limit reached. Refine the name or open a smaller folder.</p>}
    </FileDialog>
  );
}
