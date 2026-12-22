'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefCallback } from 'react';
import { FolderTree, Search, X } from 'lucide-react';
import { FilePreview, type FileLocation, type PreviewData } from './FilePreview';
import { ContentSearch, findContent, type ContentMatch } from './ContentSearch';
import { FileExplorer } from './FileExplorer';
import { PreviewSplit } from './PreviewSplit';
import { getFileIcon } from './fileIcons';
import { isFileInExplorer, previewDirectory } from './previewPaths.mjs';
import styles from './FilePreviewDialog.module.css';

interface FilePreviewDialogProps {
  preview: PreviewData;
  openPreviews?: PreviewData[];
  token: string;
  sshId?: string;
  explorerRoot?: string;
  explorerSlot?: RefCallback<HTMLElement>;
  onBrowseFile: (filePath: string, sudo: boolean) => void | Promise<void>;
  onClose: () => void;
  onSelect: (preview: PreviewData) => void;
  onCloseFile: (files: PreviewData[], active: PreviewData | null) => void;
  onOpenFile: (path: string) => Promise<void>;
  onUpdated: (preview: PreviewData) => void;
}

/** Displays the active file and its open tabs in a full-viewport modal. */
export function FilePreviewDialog({
  preview, openPreviews, token, sshId, explorerRoot, explorerSlot, onBrowseFile,
  onClose, onSelect, onCloseFile, onOpenFile, onUpdated,
}: FilePreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activeFileRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const files = openPreviews?.some((file) => file.path === preview.path)
    ? openPreviews
    : [...(openPreviews ?? []), preview];
  const [initialFolder] = useState(() => previewDirectory(preview.path));
  const [fallbackFolder, setFallbackFolder] = useState(initialFolder);
  const scope = explorerRoot ?? fallbackFolder;

  const [showSearch, setShowSearch] = useState(false);
  const [definitions, setDefinitions] = useState<{ word: string; matches: ContentMatch[]; limited: boolean }>();
  const [location, setLocation] = useState<FileLocation>();
  const [navigationStatus, setNavigationStatus] = useState('');
  const definitionRequest = useRef<AbortController | null>(null);
  const searchScope = { root: scope, token, sshId };

  useEffect(() => () => definitionRequest.current?.abort(), [scope, sshId]);

  useEffect(() => {
    function onSearchShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.altKey || event.code !== 'KeyF') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) openSearch();
    }
    window.addEventListener('keydown', onSearchShortcut, true);
    return () => window.removeEventListener('keydown', onSearchShortcut, true);
  }, []);

  function openSearch() {
    definitionRequest.current?.abort();
    setNavigationStatus('');
    setDefinitions(undefined);
    setShowSearch(true);
    dialogRef.current?.querySelector<HTMLInputElement>('[aria-label="Search file contents"]')?.focus();
  }

  async function goTo(path: string, match?: FileLocation) {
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
              <div key={file.path} className={styles.tab} data-active={selected} data-outside={outside} ref={selected ? activeFileRef : undefined}>
                <button
                  type="button"
                  className={styles.selectFile}
                  aria-current={selected ? 'true' : undefined}
                  title={outside ? `${file.path} (outside current folder)` : file.path}
                  onClick={() => { setLocation(undefined); onSelect(file); }}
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
      <PreviewSplit explorer={(
        <>
          {showSearch && <ContentSearch key={scope} scope={searchScope} definitions={definitions}
            onOpen={(match) => { void goTo(match.path, match); }} />}
          <div hidden={showSearch} className={styles.explorerHeading}><FolderTree size={15} aria-hidden="true" /> Files</div>
          <div ref={explorerSlot} className={styles.explorerBody} hidden={showSearch}>
            {!explorerSlot && (
              <FileExplorer
                token={token}
                sshId={sshId ?? null}
                initialPath={initialFolder || undefined}
                mode="tree"
                onPathChange={setFallbackFolder}
                onSelectFile={(path, sudo) => onBrowseFile(path, sudo)}
              />
            )}
          </div>
        </>
      )}>
        <div className={styles.content}>
          {navigationStatus && <div role="status" className={styles.navigationStatus}>{navigationStatus}</div>}
          <FilePreview preview={preview} token={token} sshId={sshId} location={location}
            onDefinition={goToDefinition} onUpdated={onUpdated} />
        </div>
      </PreviewSplit>
    </dialog>
  );
}
