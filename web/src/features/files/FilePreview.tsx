'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { OnMount } from '@monaco-editor/react';
import dynamic from 'next/dynamic';
import { Code, Eye, RotateCw } from 'lucide-react';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false });

function getMonacoLanguage(ext?: string, name?: string): string {
  const lowerName = (name || '').toLowerCase();
  if (
    lowerName === '.zshrc' ||
    lowerName === '.bashrc' ||
    lowerName === '.bash_profile' ||
    lowerName === '.zprofile' ||
    lowerName.startsWith('.env')
  ) {
    return 'shell';
  }
  if (lowerName === '.gitconfig' || lowerName === '.npmrc' || lowerName === 'config') {
    return 'ini';
  }
  switch ((ext || '').toLowerCase()) {
    case '.ts':
    case '.tsx':
      return 'typescript';
    case '.js':
    case '.jsx':
    case '.mjs':
      return 'javascript';
    case '.json':
      return 'json';
    case '.css':
      return 'css';
    case '.html':
    case '.htm':
      return 'html';
    case '.md':
      return 'markdown';
    case '.sh':
    case '.zsh':
      return 'shell';
    case '.py':
      return 'python';
    default:
      return 'plaintext';
  }
}

export interface PreviewData {
  path: string;
  name: string;
  kind: 'text' | 'image' | 'pdf' | 'too-large';
  ext?: string;
  content?: string;
  mime?: string;
  size?: number;
}

export interface FileLocation {
  path: string;
  line: number;
  column: number;
}

interface FilePreviewProps {
  preview: PreviewData | null;
  token?: string;
  sshId?: string | null;
  onUpdated?: (next: PreviewData) => void;
  location?: FileLocation;
  onDefinition?: (word: string, relativePath?: string) => void;
  onOpenFile?: (path: string) => void;
  onDirtyChange?: (dirty: boolean, save: () => Promise<boolean>) => void;
  onSelectionGetterChange?: (getSelection: (() => string) | null) => void;
  editorLineHeight?: number;
  editorLetterSpacing?: number;
  formatOnSave?: boolean;
}

function resolveRelativePath(baseFilePath: string, specifier: string): string {
  const parts = baseFilePath.split('/');
  parts.pop(); // remove filename
  for (const seg of specifier.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/') || '/';
}

function findImportSpecifierForWord(source: string, word: string, lineText: string): string | null {
  // 1. Direct quoted relative path on the clicked line
  const directMatch = lineText.match(/['"](\.\.?\/[^'"]+)['"]/);
  if (directMatch && !word) return directMatch[1];
  if (!word) return null;
  // 2. Match ES import or CommonJS require binding the clicked identifier
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const importRegex = new RegExp(`import\\s+[^;\\n]*\\b${escaped}\\b[^;\\n]*from\\s+['"](\\.\\.?\\/[^'"]+)['"]`);
  const impMatch = source.match(importRegex);
  if (impMatch) return impMatch[1];
  const reqRegex = new RegExp(`\\b${escaped}\\b[^=\\n]*=\\s*require\\(['"](\\.\\.?\\/[^'"]+)['"]\\)`);
  const reqMatch = source.match(reqRegex);
  if (reqMatch) return reqMatch[1];
  return null;
}

function highlightLine(line: string, ext?: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (!line.trim()) return ' ';

  const e = (ext || '').toLowerCase();
  const tokenRegex =
    e === '.json'
      ? /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|\b(\d+(?:\.\d+)?)\b/g
      : /(\/\/.*$|#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(<\/?[A-Za-z][A-Za-z0-9.-]*)|\b(import|export|from|default|const|let|var|function|return|if|else|for|while|switch|case|break|async|await|try|catch|throw|new|class|interface|type|extends|implements|true|false|null|undefined|void|as|typeof|keyof)\b|\b([A-Z][A-Za-z0-9_]*)\b|\b(\d+(?:\.\d+)?)\b/g;

  let out = '';
  let last = 0;
  for (const m of line.matchAll(tokenRegex)) {
    const idx = m.index ?? 0;
    if (idx > last) out += esc(line.slice(last, idx));

    if (e === '.json') {
      const [, str, colon, bool, num] = m;
      if (str && colon) out += `<span style="color:#9cdcfe">${esc(str)}</span>${esc(colon)}`;
      else if (str) out += `<span style="color:#ce9178">${esc(str)}</span>`;
      else if (bool) out += `<span style="color:#569cd6">${esc(bool)}</span>`;
      else if (num) out += `<span style="color:#b5cea8">${esc(num)}</span>`;
    } else {
      const [, comment, str, tag, kw, typeName, num] = m;
      if (comment) out += `<span style="color:#6a9955">${esc(comment)}</span>`;
      else if (str) out += `<span style="color:#ce9178">${esc(str)}</span>`;
      else if (tag) out += `<span style="color:#569cd6">${esc(tag)}</span>`;
      else if (kw) out += `<span style="color:#c586c0">${esc(kw)}</span>`;
      else if (typeName) out += `<span style="color:#4ec9b0">${esc(typeName)}</span>`;
      else if (num) out += `<span style="color:#b5cea8">${esc(num)}</span>`;
    }
    last = idx + m[0].length;
  }
  if (last < line.length) out += esc(line.slice(last));
  return out || ' ';
}

function renderMarkdownHtml(md: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return esc(md)
    .replace(/```([\s\S]*?)```/g, '<pre style="background:#0b0f14;padding:10px;border-radius:6px;overflow:auto;margin:8px 0"><code>$1</code></pre>')
    .replace(/^### (.*)$/gm, '<h3 style="margin:12px 0 6px;font-size:15px;color:#e6edf3">$1</h3>')
    .replace(/^## (.*)$/gm, '<h2 style="margin:14px 0 6px;font-size:17px;color:#e6edf3">$1</h2>')
    .replace(/^# (.*)$/gm, '<h1 style="margin:16px 0 8px;font-size:20px;color:#58a6ff">$1</h1>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code style="background:#171e27;padding:2px 5px;border-radius:4px;font-family:monospace">$1</code>')
    .replace(/^\s*[-*] (.*)$/gm, '<li style="margin-left:18px">$1</li>')
    .replace(/\n/g, '<br/>');
}

const savedScrollPositions = new Map<string, { top: number; left: number }>();

export function FilePreview({
  preview, token, sshId, onUpdated, onDefinition, onOpenFile, onDirtyChange, onSelectionGetterChange, location,
  editorLineHeight = 22, editorLetterSpacing = 0.4, formatOnSave = true,
}: FilePreviewProps) {
  const [rawMode, setRawMode] = useState(false);
  const [draftFile, setDraftFile] = useState(() => ({
    path: preview?.path, source: preview?.content, value: preview?.content ?? '',
  }));
  const sameSource = draftFile.path === preview?.path && draftFile.source === preview?.content;
  const draft = sameSource ? draftFile.value : preview?.content ?? '';
  if (!sameSource) setDraftFile({ path: preview?.path, source: preview?.content, value: draft });
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const editorContext = useRef({ preview, location, onDefinition, onOpenFile });

  useEffect(() => {
    editorContext.current = { preview, location, onDefinition, onOpenFile };
  }, [preview, location, onDefinition, onOpenFile]);

  useEffect(() => {
    if (location?.path === preview?.path && location) {
      setRawMode(true);
      requestAnimationFrame(revealLocation);
    }
  }, [preview?.path, location]);

  function revealLocation() {
    const editor = editorRef.current;
    const target = editorContext.current.location;
    if (!editor || !target || editor.getModel()?.uri.path !== target.path) return;
    const position = { lineNumber: target.line, column: target.column };
    editor.setPosition(position);
    editor.revealPositionInCenter(position);
    editor.focus();
  }

  const isMarkdown = preview?.kind === 'text' && preview?.ext === '.md';
  const isHtml = preview?.kind === 'text' && (preview?.ext === '.html' || preview?.ext === '.htm');

  useEffect(() => {
    if (!preview || preview.kind !== 'text') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        if (!saving) setConfirmSave(true);
      } else if (confirmSave && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (!saving) void handleSave();
      } else if (confirmSave && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setConfirmSave(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  const handleSave = async (): Promise<boolean> => {
    if (!preview || !token) return false;
    setSaving(true);
    try {
      let contentToSave = draft;
      if (formatOnSave) {
        try {
          const action = editorRef.current?.getAction('editor.action.formatDocument');
          if (action) {
            await action.run();
            const formatted = editorRef.current?.getValue();
            if (typeof formatted === 'string') contentToSave = formatted;
          }
        } catch {}
        if (preview.ext?.toLowerCase() === '.json') {
          try {
            contentToSave = JSON.stringify(JSON.parse(contentToSave), null, 2);
          } catch {}
        }
        if (contentToSave !== draft) {
          setDraftFile({ path: preview.path, source: preview.content, value: contentToSave });
        }
      }
      const res = await fetch(`/api/files/write?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: preview.path, content: contentToSave, sshId: sshId || undefined }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdated?.(updated);
        return true;
      }
      return false;
    } finally {
      setSaving(false);
      setConfirmSave(false);
    }
  };

  const isDirty = preview?.kind === 'text' && draft !== (preview?.content ?? '');
  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

  useEffect(() => {
    onDirtyChange?.(isDirty, () => saveRef.current());
  }, [isDirty, preview?.path, onDirtyChange]);

  useEffect(() => {
    if (!onSelectionGetterChange) return;
    onSelectionGetterChange(() => {
      const editor = editorRef.current;
      if (editor) {
        const selection = editor.getSelection();
        const model = editor.getModel();
        if (selection && !selection.isEmpty() && model) {
          return model.getValueInRange(selection).trim();
        }
      }
      return window.getSelection()?.toString().trim() ?? '';
    });
    return () => onSelectionGetterChange(null);
  }, [onSelectionGetterChange]);

  useEffect(() => {
    if (!preview || preview.kind !== 'text' || !token || isDirty || saving) return;
    let cancelled = false;
    const refreshFromDisk = async () => {
      try {
        const params = new URLSearchParams({ token, path: preview.path });
        if (sshId) params.set('sshId', sshId);
        const res = await fetch(`/api/files/preview?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const latest: PreviewData = await res.json();
        if (!cancelled && latest?.kind === 'text' && latest.content !== preview.content) {
          onUpdated?.(latest);
        }
      } catch {}
    };
    void refreshFromDisk();
    const timer = window.setInterval(refreshFromDisk, 3000);
    window.addEventListener('focus', refreshFromDisk);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshFromDisk);
    };
  }, [preview, token, sshId, isDirty, saving, onUpdated]);

  const markdownHtml = useMemo(() => {
    if (!isMarkdown || !preview?.content) return '';
    return renderMarkdownHtml(preview.content);
  }, [isMarkdown, preview?.content]);

  if (!preview) return null;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'var(--bg-root)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {preview.kind === 'text' && (isHtml || isMarkdown) && (
        <div
          style={{
            padding: '6px 12px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: isHtml ? 'space-between' : 'flex-end',
            alignItems: 'center',
            gap: 6,
            background: 'var(--bg-panel)',
          }}
        >
          {isHtml && (
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              title="Refresh"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                borderRadius: 5,
                padding: '4px 6px',
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <RotateCw size={12} />
            </button>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              onClick={() => setRawMode((v) => !v)}
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                borderRadius: 5,
                padding: '3px 8px',
                fontSize: 11,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {rawMode ? <Eye size={12} /> : <Code size={12} />}
              {rawMode ? 'Rendered' : 'Code'}
            </button>
          </div>
        </div>
      )}

      {preview.kind === 'pdf' && preview.content && (
        <iframe
          src={`data:application/pdf;base64,${preview.content}`}
          title={preview.name}
          style={{ width: '100%', height: '100%', border: 'none', flex: 1 }}
        />
      )}

      {preview.kind === 'image' && preview.content && (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            overflow: 'auto',
          }}
        >
          <img
            src={`data:${preview.mime};base64,${preview.content}`}
            alt={preview.name}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 6 }}
          />
        </div>
      )}

      {preview.kind === 'too-large' && (
        <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: 12 }}>
          File is too large to preview ({Math.round((preview.size || 0) / 1024)} KB).
        </div>
      )}

      {preview.kind === 'text' && isMarkdown && !rawMode && (
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 16,
            fontSize: 13.5,
            lineHeight: 1.6,
            color: 'var(--text-primary)',
          }}
          dangerouslySetInnerHTML={{ __html: markdownHtml }}
        />
      )}

      {preview.kind === 'text' && isHtml && !rawMode && (
        <iframe
          key={reloadKey}
          src={`/api/files/raw?token=${encodeURIComponent(token || '')}&path=${encodeURIComponent(preview.path)}`}
          title={preview.name}
          style={{ width: '100%', height: '100%', border: 'none', flex: 1, background: '#ffffff' }}
        />
      )}

      {preview.kind === 'text' && (!isMarkdown || rawMode) && (!isHtml || rawMode) && (
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <MonacoEditor
            height="100%"
            theme="shelldeck-dark"
            path={preview.path}
            beforeMount={(monaco) => {
              monaco.editor.defineTheme('shelldeck-dark', {
                base: 'vs-dark',
                inherit: true,
                rules: [],
                colors: {
                  'editor.background': '#0b0f14',
                  'editorGutter.background': '#0b0f14',
                },
              });

              const compilerOptions = {
                target: monaco.languages.typescript.ScriptTarget.ESNext,
                module: monaco.languages.typescript.ModuleKind.ESNext,
                moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
                jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
                allowJs: true,
                allowNonTsExtensions: true,
                esModuleInterop: true,
              };
              // WHY: File preview runs without project tsconfig/types, so Monaco's built-in
              // TS/JS worker produces false-positive diagnostics during edits (e.g. commenting code).
              const diagnosticsOptions = {
                noSemanticValidation: true,
                noSyntaxValidation: true,
              };
              for (const defaults of [
                monaco.languages.typescript.typescriptDefaults,
                monaco.languages.typescript.javascriptDefaults,
              ]) {
                defaults.setCompilerOptions(compilerOptions);
                defaults.setDiagnosticsOptions(diagnosticsOptions);
              }
            }}
            language={getMonacoLanguage(preview.ext, preview.name)}
            value={draft}
            onChange={(value) => setDraftFile({ path: preview.path, source: preview.content, value: value ?? '' })}
            onMount={(editor) => {
              editorRef.current = editor;
              editor.onDidDispose(() => { editorRef.current = null; });
              let allowScrollSave = false;
              editor.onDidScrollChange((e) => {
                if (!allowScrollSave) return;
                const uri = editor.getModel()?.uri.path;
                if (uri) savedScrollPositions.set(uri, { top: e.scrollTop, left: e.scrollLeft });
              });
              const restoreScroll = () => {
                const filePath = editor.getModel()?.uri.path;
                const saved = filePath ? savedScrollPositions.get(filePath) : undefined;
                if (!editorContext.current.location && saved) {
                  editor.setScrollPosition({ scrollTop: saved.top, scrollLeft: saved.left });
                }
                allowScrollSave = true;
              };
              editor.onDidChangeModel(() => {
                allowScrollSave = false;
                requestAnimationFrame(() => {
                  revealLocation();
                  restoreScroll();
                });
              });
              requestAnimationFrame(() => {
                revealLocation();
                restoreScroll();
              });
              editor.onMouseDown((event) => {
                const { preview: file, onDefinition: goToDefinition, onOpenFile: openFile } = editorContext.current;
                const position = event.target.position;
                if ((!event.event.metaKey && !event.event.ctrlKey) || (!goToDefinition && !openFile) || !file || !position) return;
                const model = editor.getModel();
                if (!model) return;
                const line = model.getLineContent(position.lineNumber);
                const direct = /['"](\.\.?\/[^'"]+)['"]/.exec(line);
                const onPath = direct && position.column > direct.index + 1 &&
                  position.column <= direct.index + direct[0].length;
                const word = onPath ? '' : model.getWordAtPosition(position)?.word;
                if (!word && !onPath) return;
                const specifier = onPath ? direct[1] : findImportSpecifierForWord(model.getValue(), word ?? '', line);
                if (!goToDefinition && !specifier) return;
                event.event.preventDefault();
                event.event.stopPropagation();
                const path = specifier ? resolveRelativePath(file.path, specifier) : undefined;
                if (goToDefinition) goToDefinition(word ?? '', path);
                else if (path) openFile?.(path);
              });
            }}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              lineHeight: editorLineHeight,
              letterSpacing: editorLetterSpacing,
              tabSize: 2,
              wordWrap: 'on',
              automaticLayout: true,
            }}
          />
        </div>
      )}

      {confirmSave && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 140,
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
            <div style={{ fontSize: 14, fontWeight: 600 }}>Save Changes?</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Save changes to <strong style={{ color: 'var(--text-primary)' }}>{preview.name}</strong>?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setConfirmSave(false)}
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
                onClick={handleSave}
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
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
