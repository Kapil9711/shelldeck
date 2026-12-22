'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefCallback } from 'react';
import { FolderTree, X } from 'lucide-react';
import { FilePreview, type PreviewData } from './FilePreview';
import { FileExplorer } from './FileExplorer';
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
  onOpenFile: (path: string) => void;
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
  const directory = previewDirectory(preview.path);
  const [initialFolder] = useState(directory);
  const [fallbackFolder, setFallbackFolder] = useState(initialFolder);
  const scope = explorerRoot ?? fallbackFolder;
  const outsideFolder = !isFileInExplorer(preview.path, scope);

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
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className={styles.header}>
        <div className={styles.fileIcon}>{getFileIcon(preview.name, false)}</div>
        <div className={styles.identity} title={preview.path}>
          <h2 id={titleId} className={styles.filename}>{preview.name}</h2>
          {directory && <div className={styles.directory}>{directory}</div>}
        </div>
        {outsideFolder && <span className={styles.outsideLabel}>Outside current folder</span>}
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close file preview" title="Close file preview (Esc)">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.split}>
        <aside className={styles.explorer} aria-label="File explorer">
          <div className={styles.explorerHeading}><FolderTree size={15} aria-hidden="true" /> Files</div>
          <div ref={explorerSlot} className={styles.explorerBody}>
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
        </aside>
        <div className={styles.editor}>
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
                    onClick={() => onSelect(file)}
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
          <div className={styles.content}>
            <FilePreview preview={preview} token={token} sshId={sshId} onOpenFile={onOpenFile} onUpdated={onUpdated} />
          </div>
        </div>
      </div>
    </dialog>
  );
}
