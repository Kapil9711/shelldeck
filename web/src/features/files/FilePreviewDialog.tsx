'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefCallback } from 'react';
import { ChevronDown, ChevronRight, FolderTree, GripVertical, Search, X } from 'lucide-react';
import { FilePreview, type FileLocation, type PreviewData } from './FilePreview';
import { ContentSearch, findContent, type ContentMatch } from './ContentSearch';
import { FileExplorer } from './FileExplorer';
import { FindFileDialog } from './FileExplorerActions';
import { PreviewSplit } from './PreviewSplit';
import { getFileIcon } from './fileIcons';
import { isFileInExplorer, previewDirectory } from './previewPaths.mjs';
import { reorderOpenFiles } from './reorderTabs.mjs';
import styles from './FilePreviewDialog.module.css';

interface FilePreviewDialogProps {
  preview: PreviewData;
  openPreviews?: PreviewData[];
  token: string;
  sshId?: string;
  explorerRoot?: string;
  explorerSlot?: RefCallback<HTMLElement>;
  folders?: string[];
  onFoldersChange?: (folders: string[]) => void;
  editorLineHeight?: number;
  editorLetterSpacing?: number;
  formatOnSave?: boolean;
  onBrowseFile: (filePath: string, sudo: boolean) => void | Promise<void>;
  onClose: () => void;
  onSelect: (preview: PreviewData) => void;
  onReorder?: (files: PreviewData[]) => void;
  onCloseFile: (files: PreviewData[], active: PreviewData | null) => void;
  onOpenFile: (path: string) => Promise<void>;
  onUpdated: (preview: PreviewData) => void;
}

/** Displays the active file and its open tabs in a full-viewport modal. */
export function FilePreviewDialog({
  preview, openPreviews, token, sshId, explorerRoot, explorerSlot, folders, onFoldersChange,
  editorLineHeight, editorLetterSpacing, formatOnSave, onBrowseFile,
  onClose, onSelect, onReorder, onCloseFile, onOpenFile, onUpdated,
}: FilePreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activeFileRef = useRef<HTMLDivElement>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const files = openPreviews?.some((file) => file.path === preview.path)
    ? openPreviews
    : [...(openPreviews ?? []), preview];
  const [initialFolder] = useState(() => previewDirectory(preview.path));
  const [fallbackFolder, setFallbackFolder] = useState(initialFolder);
  const scope = explorerRoot ?? fallbackFolder;

  const [showSearch, setShowSearch] = useState(false);
  const [showFindFile, setShowFindFile] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try {
      return window.localStorage.getItem('shelldeck:previewSidebarHidden') === 'true';
    } catch {
      return false;
    }
  });
  const [localFolderOrder, setLocalFolderOrder] = useState<string[]>(() => {
    const roots: string[] = [];
    const addRoot = (candidate: string) => {
      if (!candidate) return;
      if (roots.some((existing) => existing === candidate || isFileInExplorer(candidate, existing))) return;
      roots.push(candidate);
    };
    if (explorerRoot) addRoot(explorerRoot);
    for (const file of files) {
      addRoot(previewDirectory(file.path));
    }
    return roots;
  });
  const folderOrder = folders ?? localFolderOrder;
  const setFolderOrder = (updater: (prev: string[]) => string[]) => {
    const next = updater(folderOrder);
    if (next === folderOrder) return;
    if (onFoldersChange) onFoldersChange(next);
    else setLocalFolderOrder(next);
  };
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [draggedFolder, setDraggedFolder] = useState<string | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [searchSeed, setSearchSeed] = useState<{ query: string; trigger: number }>({ query: '', trigger: 0 });
  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<
    { type: 'select'; file: PreviewData } | { type: 'open'; path: string; match?: FileLocation } | { type: 'close' } | null
  >(null);
  const [savingBeforeSwitch, setSavingBeforeSwitch] = useState(false);
  const dirtyRef = useRef(false);
  const saveActiveRef = useRef<(() => Promise<boolean>) | null>(null);
  const getSelectionRef = useRef<(() => string) | null>(null);
  const [definitions, setDefinitions] = useState<{ word: string; matches: ContentMatch[]; limited: boolean }>();
  const [location, setLocation] = useState<FileLocation>();
  const [navigationStatus, setNavigationStatus] = useState('');
  const definitionRequest = useRef<AbortController | null>(null);
  const searchScope = { root: scope, token, sshId };

  useEffect(() => () => definitionRequest.current?.abort(), [scope, sshId]);

  const fileFolder =
    folderOrder.find((root) => isFileInExplorer(preview.path, root)) ?? previewDirectory(preview.path);
  const [selectedFolder, setSelectedFolder] = useState<string>(() => folderOrder[0] || fileFolder);
  const activeFolder =
    (selectedFolder && folderOrder.includes(selectedFolder) ? selectedFolder : undefined) ??
    folderOrder[0] ??
    fileFolder;
  const prevPreviewPathRef = useRef(preview.path);

  useEffect(() => {
    const switchedFile = prevPreviewPathRef.current !== preview.path;
    prevPreviewPathRef.current = preview.path;
    if (switchedFile && fileFolder) {
      setSelectedFolder(fileFolder);
      setCollapsedFolders((prev) => (prev[fileFolder] ? { ...prev, [fileFolder]: false } : prev));
      setFolderOrder((prev) => {
        if (!prev.includes(fileFolder) || prev[0] === fileFolder) return prev;
        return [fileFolder, ...prev.filter((dir) => dir !== fileFolder)];
      });
    } else if (activeFolder) {
      setCollapsedFolders((prev) => (prev[activeFolder] ? { ...prev, [activeFolder]: false } : prev));
    }
  }, [activeFolder, fileFolder, preview.path]);

  useEffect(() => {
    if (sidebarScrollRef.current) {
      sidebarScrollRef.current.scrollTop = 0;
    }
  }, [activeFolder]);

  useEffect(() => {
    setFolderOrder((prev) => {
      const next = prev.slice();
      let changed = false;
      const addRoot = (candidate: string, prepend = false) => {
        if (!candidate) return;
        const existingIndex = next.findIndex((existing) => existing === candidate || isFileInExplorer(candidate, existing));
        if (existingIndex !== -1) {
          if (prepend && existingIndex !== 0) {
            const [item] = next.splice(existingIndex, 1);
            next.unshift(item);
            changed = true;
          }
          return;
        }
        if (prepend) next.unshift(candidate);
        else next.push(candidate);
        changed = true;
      };
      if (explorerRoot) addRoot(explorerRoot, true);
      for (const file of files) {
        addRoot(previewDirectory(file.path));
      }
      return changed ? next : prev;
    });
  }, [explorerRoot, files]);

  useEffect(() => {
    function onSearchShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (event.shiftKey && event.code === 'KeyF') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) openSearch();
      } else if (!event.shiftKey && event.code === 'KeyP') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) setShowFindFile(true);
      } else if (!event.shiftKey && event.code === 'KeyJ') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) requestClose();
      } else if (!event.shiftKey && event.code === 'KeyB') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          setSidebarHidden((prev) => {
            const next = !prev;
            try { window.localStorage.setItem('shelldeck:previewSidebarHidden', String(next)); } catch {}
            return next;
          });
        }
      }
    }
    window.addEventListener('keydown', onSearchShortcut, true);
    return () => window.removeEventListener('keydown', onSearchShortcut, true);
  }, []);

  function openSearch() {
    const selectedText = (getSelectionRef.current?.() || window.getSelection()?.toString() || '').trim();
    definitionRequest.current?.abort();
    setNavigationStatus('');
    setDefinitions(undefined);
    setSearchSeed((prev) => ({ query: selectedText, trigger: prev.trigger + 1 }));
    setShowSearch(true);
    dialogRef.current?.querySelector<HTMLInputElement>('[aria-label="Search file contents"]')?.focus();
  }

  async function performGoTo(path: string, match?: FileLocation) {
    setNavigationStatus('');
    try {
      const file = files.find((item) => item.path === path);
      if (file) onSelect(file);
      else await onOpenFile(path);
      setLocation(match ? { ...match } : undefined);
    } catch (error) {
      setNavigationStatus((error as Error).message);
    }
  }

  async function goTo(path: string, match?: FileLocation) {
    if (path !== preview.path && dirtyRef.current) {
      setPendingSwitch({ type: 'open', path, match });
      return;
    }
    await performGoTo(path, match);
  }

  function requestSelect(file: PreviewData) {
    if (file.path !== preview.path && dirtyRef.current) {
      setPendingSwitch({ type: 'select', file });
      return;
    }
    setLocation(undefined);
    onSelect(file);
  }

  function requestClose() {
    if (dirtyRef.current) {
      setPendingSwitch({ type: 'close' });
      return;
    }
    onClose();
  }

  async function executePendingSwitch() {
    if (!pendingSwitch) return;
    const action = pendingSwitch;
    setPendingSwitch(null);
    if (action.type === 'close') {
      onClose();
    } else if (action.type === 'select') {
      setLocation(undefined);
      onSelect(action.file);
    } else {
      await performGoTo(action.path, action.match);
    }
  }

  async function goToDefinition(word: string, modulePath?: string) {
    definitionRequest.current?.abort();
    const request = new AbortController();
    definitionRequest.current = request;
    setNavigationStatus(word ? `Finding definition of ${word}…` : '');
    try {
      if (word) {
        const result = await findContent(searchScope, word, request.signal, true);
        if (request.signal.aborted) return;
        const imported = modulePath && result.matches.filter(({ path }) =>
          path === modulePath || path.replace(/\.[^.\/]+$/, '') === modulePath ||
          path.replace(/\/index\.[^.\/]+$/, '') === modulePath);
        const local = result.matches.filter(({ path }) => path === preview.path);
        const matches = modulePath ? imported || [] : local.length ? local : result.matches;
        if (matches.length === 1 && (!result.limited || modulePath || local.length)) {
          await goTo(matches[0].path, matches[0]);
          return;
        }
        if (matches.length) {
          setNavigationStatus('');
          setDefinitions({ word, matches, limited: result.limited });
          setShowSearch(true);
          return;
        }
        if (!modulePath) {
          setNavigationStatus(result.limited ? `No definition found for ${word} within search limits.` : `No definition found for ${word}.`);
          return;
        }
      }
      await goTo(modulePath!);
    } catch (error) {
      if (!request.signal.aborted) setNavigationStatus((error as Error).message);
    }
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    activeFileRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [preview.path]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault();
        if (showSearch) {
          setShowSearch(false);
          setDefinitions(undefined);
        } else onClose(); }}
    >
      <header className={styles.header}>
        <h2 id={titleId} className={styles.screenReaderTitle}>{preview.name}</h2>
        <nav className={styles.tabs} aria-label="Open files">
          {files.map((file) => {
            const selected = file.path === preview.path;
            const outside = !isFileInExplorer(file.path, scope);
            return (
              <div
                key={file.path}
                className={styles.tab}
                data-active={selected}
                data-outside={outside}
                data-dragging={draggedPath === file.path}
                data-drag-over={dragOverPath === file.path && draggedPath !== file.path}
                draggable={files.length > 1}
                onDragStart={(event) => {
                  setDraggedPath(file.path);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', file.path);
                }}
                onDragOver={(event) => {
                  if (!draggedPath || draggedPath === file.path) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDragOverPath(file.path);
                }}
                onDragLeave={() => {
                  if (dragOverPath === file.path) setDragOverPath(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const source = draggedPath || event.dataTransfer.getData('text/plain');
                  setDraggedPath(null);
                  setDragOverPath(null);
                  if (!source || source === file.path) return;
                  const next = reorderOpenFiles(files, source, file.path) as PreviewData[];
                  if (next !== files) onReorder?.(next);
                }}
                onDragEnd={() => {
                  setDraggedPath(null);
                  setDragOverPath(null);
                }}
                ref={selected ? activeFileRef : undefined}
              >
                <button
                  type="button"
                  className={styles.selectFile}
                  aria-current={selected ? 'true' : undefined}
                  title={outside ? `${file.path} (outside current folder)` : file.path}
                  onClick={() => requestSelect(file)}
                >
                  {getFileIcon(file.name, false)}
                  <span>{file.name}</span>
                </button>
                <button
                  type="button"
                  className={styles.closeFile}
                  aria-label={`Close ${file.name}`}
                  onClick={() => {
                    const next = files.filter((item) => item.path !== file.path);
                    onCloseFile(next, selected ? next.at(-1) ?? null : preview);
                  }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </nav>
        <button type="button" className={styles.close} onClick={() => {
          if (showSearch) {
            setShowSearch(false);
            setDefinitions(undefined);
          } else openSearch();
        }} aria-label="Search workspace" aria-pressed={showSearch} title="Search workspace (⌘⇧F)">
          <Search size={17} aria-hidden="true" />
        </button>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close file preview" title="Close file preview (Esc)">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <PreviewSplit hideExplorer={sidebarHidden} explorer={(
        <>
          {showSearch && <ContentSearch key={scope} scope={searchScope} definitions={definitions}
            initialQuery={searchSeed.query} searchTrigger={searchSeed.trigger}
            onClose={() => { setShowSearch(false); setDefinitions(undefined); }}
            onOpen={(match) => { void goTo(match.path, match); }} />}
          <div hidden={showSearch} className={styles.explorerHeading}><FolderTree size={15} aria-hidden="true" /> Files</div>
          <div ref={explorerSlot} className={styles.explorerBody} hidden={showSearch}>
            {!explorerSlot && (
              <div ref={sidebarScrollRef} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '6px 0', overflowY: 'auto', height: '100%' }}>
                {(folderOrder.length ? folderOrder : [initialFolder].filter(Boolean)).map((folderPath) => {
                  const collapsed = Boolean(collapsedFolders[folderPath]);
                  const isSelectedFolder = folderPath === activeFolder;
                  const label = folderPath.replace(/\/+$/, '').split('/').pop() || folderPath || '/';
                  return (
                    <section
                      key={folderPath}
                      data-active-folder={isSelectedFolder ? 'true' : undefined}
                      draggable={folderOrder.length > 1}
                      onDragStart={(event) => {
                        setDraggedFolder(folderPath);
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', folderPath);
                      }}
                      onDragOver={(event) => {
                        if (!draggedFolder || draggedFolder === folderPath) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setDragOverFolder(folderPath);
                      }}
                      onDragLeave={() => {
                        if (dragOverFolder === folderPath) setDragOverFolder(null);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const source = draggedFolder || event.dataTransfer.getData('text/plain');
                        setDraggedFolder(null);
                        setDragOverFolder(null);
                        if (!source || source === folderPath) return;
                        setFolderOrder((prev) => {
                          const from = prev.indexOf(source);
                          const to = prev.indexOf(folderPath);
                          if (from === -1 || to === -1) return prev;
                          const next = prev.slice();
                          const [moved] = next.splice(from, 1);
                          next.splice(to, 0, moved);
                          return next;
                        });
                      }}
                      onDragEnd={() => {
                        setDraggedFolder(null);
                        setDragOverFolder(null);
                      }}
                      style={{
                        borderTop: dragOverFolder === folderPath && draggedFolder !== folderPath ? '2px solid var(--accent-blue)' : '1px solid var(--border)',
                        borderBottom: '1px solid var(--border)',
                        borderLeft: isSelectedFolder ? '2px solid var(--accent-blue)' : '2px solid transparent',
                        opacity: draggedFolder === folderPath ? 0.5 : 1,
                        background: 'var(--bg-panel)',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          background: isSelectedFolder ? 'var(--bg-hover)' : 'var(--bg-elevated)',
                        }}
                      >
                        <button
                          type="button"
                          title={folderPath}
                          aria-current={isSelectedFolder ? 'true' : undefined}
                          onClick={() => setCollapsedFolders((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }))}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '6px 8px',
                            background: 'transparent',
                            border: 'none',
                            color: isSelectedFolder ? 'var(--accent-blue)' : 'var(--text-primary)',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <GripVertical size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
                          {collapsed ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${label} from sidebar`}
                          title={`Remove ${label}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setFolderOrder((prev) => prev.filter((item) => item !== folderPath));
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '4px 6px',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                      {!collapsed && (
                        <FileExplorer
                          token={token}
                          sshId={sshId ?? null}
                          initialPath={folderPath || undefined}
                          activeFilePath={preview.path}
                          mode="tree"
                          onPathChange={setFallbackFolder}
                          onSelectFile={(path, sudo) => onBrowseFile(path, sudo)}
                        />
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}>
        <div className={styles.content}>
          {navigationStatus && <div role="status" className={styles.navigationStatus}>{navigationStatus}</div>}
          <FilePreview preview={preview} token={token} sshId={sshId} location={location}
            editorLineHeight={editorLineHeight}
            editorLetterSpacing={editorLetterSpacing}
            formatOnSave={formatOnSave}
            onDirtyChange={(dirty, save) => {
              dirtyRef.current = dirty;
              saveActiveRef.current = save;
            }}
            onSelectionGetterChange={(getter) => {
              getSelectionRef.current = getter;
            }}
            onDefinition={goToDefinition} onUpdated={onUpdated} />
        </div>
      </PreviewSplit>
      {showFindFile && (
        <FindFileDialog
          token={token}
          sshId={sshId ?? null}
          root={scope}
          showHidden={true}
          onOpen={(path) => {
            setShowFindFile(false);
            void goTo(path);
          }}
          onClose={() => setShowFindFile(false)}
        />
      )}
      {pendingSwitch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved changes"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: 18,
              maxWidth: 380,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
              Unsaved changes
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              Save changes to <strong>{preview.name}</strong> before {pendingSwitch.type === 'close' ? 'closing' : 'switching files'}?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                disabled={savingBeforeSwitch}
                onClick={() => setPendingSwitch(null)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 5,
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
                type="button"
                disabled={savingBeforeSwitch}
                onClick={() => void executePendingSwitch()}
                style={{
                  padding: '6px 12px',
                  borderRadius: 5,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-root)',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Don&apos;t Save
              </button>
              <button
                type="button"
                disabled={savingBeforeSwitch}
                onClick={async () => {
                  setSavingBeforeSwitch(true);
                  const saved = (await saveActiveRef.current?.()) ?? false;
                  setSavingBeforeSwitch(false);
                  if (saved) void executePendingSwitch();
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 5,
                  border: 'none',
                  background: 'var(--accent-blue)',
                  color: '#0b0f14',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {savingBeforeSwitch ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
