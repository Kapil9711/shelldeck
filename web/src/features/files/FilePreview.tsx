'use client';

import { useEffect, useMemo, useState } from 'react';
import { Code, Edit3, Eye, RotateCw, Save } from 'lucide-react';

export interface PreviewData {
  path: string;
  name: string;
  kind: 'text' | 'image' | 'pdf' | 'too-large';
  ext?: string;
  content?: string;
  mime?: string;
  size?: number;
}

interface FilePreviewProps {
  preview: PreviewData | null;
  token?: string;
  onClose: () => void;
  onUpdated?: (next: PreviewData) => void;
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

export function FilePreview({ preview, token, onUpdated }: FilePreviewProps) {
  const [rawMode, setRawMode] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const isMarkdown = preview?.kind === 'text' && preview?.ext === '.md';
  const isHtml = preview?.kind === 'text' && (preview?.ext === '.html' || preview?.ext === '.htm');

  useEffect(() => {
    setEditMode(false);
    setDraft(preview?.content || '');
  }, [preview?.path, preview?.content]);

  const handleSave = async () => {
    if (!preview || !token) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/files/write?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: preview.path, content: draft }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdated?.(updated);
        setEditMode(false);
      }
    } finally {
      setSaving(false);
    }
  };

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
      {preview.kind === 'text' && (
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
            {editMode ? (
              <button
                onClick={handleSave}
                disabled={saving}
                style={{
                  background: 'var(--accent)',
                  border: 'none',
                  color: '#0b0f14',
                  fontWeight: 600,
                  borderRadius: 5,
                  padding: '3px 9px',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Save size={12} /> {saving ? 'Saving...' : 'Save'}
              </button>
            ) : (
              <button
                onClick={() => {
                  setDraft(preview.content || '');
                  setEditMode(true);
                }}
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
                  gap: 4,
                }}
              >
                <Edit3 size={12} /> Edit
              </button>
            )}
            {(isMarkdown || isHtml) && !editMode && (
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
                {rawMode ? 'Rendered' : 'Raw'}
              </button>
            )}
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

      {preview.kind === 'text' && editMode && (
        <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg-root)' }}>
          <div style={{ position: 'relative', minHeight: '100%' }}>
            <pre
              aria-hidden
              style={{
                position: 'relative',
                margin: 0,
                padding: 14,
                fontSize: 12.5,
                lineHeight: 1.55,
                fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                pointerEvents: 'none',
                minHeight: '100%',
              }}
              dangerouslySetInnerHTML={{
                __html:
                  draft
                    .split('\n')
                    .map((l) => highlightLine(l, preview.ext))
                    .join('\n') + '\n',
              }}
            />
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                margin: 0,
                padding: 14,
                border: 'none',
                outline: 'none',
                resize: 'none',
                overflow: 'hidden',
                background: 'transparent',
                color: 'transparent',
                caretColor: '#e6edf3',
                fontSize: 12.5,
                lineHeight: 1.55,
                fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            />
          </div>
        </div>
      )}

      {preview.kind === 'text' && !editMode && isMarkdown && !rawMode && (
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

      {preview.kind === 'text' && !editMode && isHtml && !rawMode && (
        <iframe
          key={reloadKey}
          src={`/api/files/raw?token=${encodeURIComponent(token || '')}&path=${encodeURIComponent(preview.path)}`}
          title={preview.name}
          style={{ width: '100%', height: '100%', border: 'none', flex: 1, background: '#ffffff' }}
        />
      )}

      {preview.kind === 'text' && !editMode && (!isMarkdown || rawMode) && (!isHtml || rawMode) && (
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '10px 0',
            fontSize: 12.5,
            lineHeight: 1.55,
            fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
            color: 'var(--text-primary)',
          }}
        >
          {(preview.content || '').split('\n').map((line, i) => (
            <div
              key={i}
              style={{
                padding: '0 14px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              <span style={{ display: 'inline-block', width: 42, color: 'var(--text-muted)', userSelect: 'none' }}>
                {i + 1}
              </span>
              <span dangerouslySetInnerHTML={{ __html: highlightLine(line, preview.ext) }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
