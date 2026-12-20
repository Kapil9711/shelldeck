'use client';

import { useEffect, useState } from 'react';
import { Check, Edit3, Plus, RotateCw, Save, Trash2, X } from 'lucide-react';

interface ContextPanelProps {
  token: string;
  sshId?: string | null;
}

export function ContextPanel({ token, sshId }: ContextPanelProps) {
  const [filePath, setFilePath] = useState('');
  const [content, setContent] = useState('');
  const [draft, setDraft] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [entry, setEntry] = useState('');
  const [source, setSource] = useState<'agy' | 'codex' | 'user'>('user');

  const load = async () => {
    if (!token) return;
    const q = new URLSearchParams({ token });
    if (sshId) q.set('sshId', sshId);
    const res = await fetch(`/api/context?${q.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setFilePath(data.path);
      setContent(data.content);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(() => {
      if (!editMode) load();
    }, 2500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, editMode]);

  const handleAppend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entry.trim()) return;
    const res = await fetch(`/api/context/append?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry, source, sshId: sshId || undefined }),
    });
    if (res.ok) {
      const data = await res.json();
      setContent(data.content);
      setEntry('');
    }
  };

  const handleSave = async () => {
    if (!token || !filePath) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/files/write?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, content: draft, sshId: sshId || undefined }),
      });
      if (res.ok) {
        setContent(draft);
        setEditMode(false);
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 1800);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    const res = await fetch(`/api/context/clear?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sshId: sshId || undefined }),
    });
    if (res.ok) {
      const data = await res.json();
      setContent(data.content);
    }
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'var(--bg-panel)',
        display: 'flex',
        flexDirection: 'column',
        fontSize: 12,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '6px 10px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <span
          title={filePath}
          style={{
            fontSize: 11,
            color: 'var(--text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          $SHELLDECK_CONTEXT_FILE
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {savedToast && (
            <span style={{ color: 'var(--accent)', fontSize: 11, display: 'flex', alignItems: 'center', gap: 2 }}>
              <Check size={11} /> Saved
            </span>
          )}
          {editMode ? (
            <>
              <button
                onClick={handleSave}
                disabled={saving}
                style={{
                  background: 'var(--accent)',
                  border: 'none',
                  color: '#0b0f14',
                  fontWeight: 600,
                  borderRadius: 4,
                  padding: '3px 7px',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <Save size={11} /> {saving ? '...' : 'Save'}
              </button>
              <button
                onClick={() => {
                  setDraft(content);
                  setEditMode(false);
                }}
                title="Cancel"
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
                <X size={12} />
              </button>
            </>
          ) : (
            <button
              onClick={() => {
                setDraft(content);
                setEditMode(true);
              }}
              title="Edit context.md"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                borderRadius: 4,
                padding: '3px 7px',
                fontSize: 11,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <Edit3 size={11} /> Edit
            </button>
          )}
          <button
            onClick={load}
            title="Refresh"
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
            onClick={handleClear}
            title="Clear shared context"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              color: 'var(--danger)',
              borderRadius: 4,
              padding: 4,
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      <form
        onSubmit={handleAppend}
        style={{
          padding: 8,
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as 'agy' | 'codex' | 'user')}
            style={{
              padding: '4px 6px',
              borderRadius: 5,
              border: '1px solid var(--border)',
              background: 'var(--bg-root)',
              color: 'var(--text-primary)',
              fontSize: 11.5,
            }}
          >
            <option value="user">user</option>
            <option value="agy">antigravity</option>
            <option value="codex">codex</option>
          </select>
          <input
            placeholder="Add shared note or handoff..."
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            style={{
              flex: 1,
              padding: '5px 8px',
              borderRadius: 5,
              border: '1px solid var(--border)',
              background: 'var(--bg-root)',
              color: 'var(--text-primary)',
              fontSize: 12,
            }}
          />
          <button
            type="submit"
            title="Append to shared context"
            style={{
              padding: '5px 8px',
              borderRadius: 5,
              border: 'none',
              background: 'var(--accent)',
              color: '#0b0f14',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Plus size={13} />
          </button>
        </div>
      </form>

      {editMode ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          style={{
            flex: 1,
            width: '100%',
            padding: 10,
            border: 'none',
            outline: 'none',
            resize: 'none',
            background: 'var(--bg-root)',
            color: 'var(--text-primary)',
            fontSize: 11.5,
            lineHeight: 1.5,
            fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
          }}
        />
      ) : (
        <pre
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 10,
            fontSize: 11.5,
            lineHeight: 1.5,
            fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            color: 'var(--text-primary)',
          }}
        >
          {content}
        </pre>
      )}
    </div>
  );
}
