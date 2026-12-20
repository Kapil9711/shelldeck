'use client';

import { useEffect, useState } from 'react';
import { Check, Edit3, Save, Send, X } from 'lucide-react';

interface RulesPanelProps {
  token: string;
  sshId?: string | null;
}

export function RulesPanel({ token, sshId }: RulesPanelProps) {
  const [target, setTarget] = useState<'agy' | 'codex'>('agy');
  const [filePath, setFilePath] = useState('');
  const [content, setContent] = useState('');
  const [draft, setDraft] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const load = async (t: 'agy' | 'codex') => {
    if (!token) return;
    const q = new URLSearchParams({ token, target: t });
    if (sshId) q.set('sshId', sshId);
    const res = await fetch(`/api/rules?${q.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setFilePath(data.path);
      setContent(data.content);
      setDraft(data.content);
      setEditMode(false);
    }
  };

  useEffect(() => {
    load(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, target]);

  const handleSave = async () => {
    if (!token) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/rules?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, content: draft, sshId: sshId || undefined }),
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
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value as 'agy' | 'codex')}
          style={{
            padding: '4px 6px',
            borderRadius: 5,
            border: '1px solid var(--border)',
            background: 'var(--bg-root)',
            color: 'var(--text-primary)',
            fontSize: 11.5,
            minWidth: 0,
          }}
        >
          <option value="agy">Antigravity (~/.gemini/GEMINI.md)</option>
          <option value="codex">Codex (~/.codex/AGENTS.md)</option>
        </select>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {savedToast && (
            <span style={{ color: 'var(--accent)', fontSize: 11, display: 'flex', alignItems: 'center', gap: 3 }}>
              <Check size={12} /> Saved
            </span>
          )}
          {editMode ? (
            <>
              <button
                onClick={handleSave}
                disabled={saving}
                title={filePath}
                style={{
                  padding: '4px 9px',
                  borderRadius: 5,
                  border: 'none',
                  background: 'var(--accent)',
                  color: '#0b0f14',
                  fontWeight: 600,
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Save size={12} /> {saving ? 'Saving...' : 'Save'}
              </button>
              <button
                onClick={() => {
                  setDraft(content);
                  setEditMode(false);
                }}
                title="Cancel"
                style={{
                  padding: '4px 6px',
                  borderRadius: 5,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-muted)',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <X size={12} />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  const ruleFile = target === 'codex' ? '~/.codex/AGENTS.md' : '~/.gemini/GEMINI.md';
                  window.dispatchEvent(
                    new CustomEvent('shelldeck:send-to-terminal', {
                      detail: `Re-read ${ruleFile} and follow all rules strictly.\r`,
                    })
                  );
                }}
                title="Send rules reminder to active terminal"
                style={{
                  padding: '4px 8px',
                  borderRadius: 5,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  color: 'var(--accent-blue)',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Send size={11} /> Remind
              </button>
              <button
                onClick={() => {
                  setDraft(content);
                  setEditMode(true);
                }}
                title={filePath}
                style={{
                  padding: '4px 9px',
                  borderRadius: 5,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Edit3 size={12} /> Edit
              </button>
            </>
          )}
        </div>
      </div>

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
            fontSize: 12,
            lineHeight: 1.5,
            fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
          }}
        />
      ) : (
        <pre
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 12,
            fontSize: 12,
            lineHeight: 1.55,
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
