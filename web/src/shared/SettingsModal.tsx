'use client';

import { Download, Settings, Upload, X } from 'lucide-react';
import { MongoWorkspaceSettings } from './MongoWorkspaceSettings';
import { EXPLORER_HIDDEN_KEY, EXPLORER_SORT_KEY, normalizeExplorerSort } from '@/features/files/explorerPreferences';

export interface AppearancePrefs {
  fontFamily: string;
  theme: 'wave' | 'midnight' | 'dracula' | 'tokyonight' | 'nord' | 'monokai';
  accent: string;
  iconPack: 'material' | 'minimal';
  editorLineHeight?: number;
  editorLetterSpacing?: number;
  formatOnSave?: boolean;
}

export const DEFAULT_PREFS: AppearancePrefs = {
  fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
  theme: 'wave',
  accent: '#3fb950',
  iconPack: 'material',
  editorLineHeight: 22,
  editorLetterSpacing: 0.4,
  formatOnSave: true,
};

interface SettingsModalProps {
  open: boolean;
  token: string;
  prefs: AppearancePrefs;
  onChangePrefs: (next: AppearancePrefs) => void;
  onClose: () => void;
  onImported: () => void;
}

export function SettingsModal({ open, token, prefs, onChangePrefs, onClose, onImported }: SettingsModalProps) {
  if (!open) return null;

  const updatePref = <K extends keyof AppearancePrefs>(key: K, val: AppearancePrefs[K]) => {
    onChangePrefs({ ...prefs, [key]: val });
  };

  const handleExport = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      workspaces: localStorage.getItem('shelldeck:workspaces'),
      showHidden: localStorage.getItem(EXPLORER_HIDDEN_KEY),
      fileSort: normalizeExplorerSort(localStorage.getItem(EXPLORER_SORT_KEY)),
      prefs: localStorage.getItem('shelldeck:prefs'),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shelldeck-state-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data.workspaces) localStorage.setItem('shelldeck:workspaces', data.workspaces);
      if (data.showHidden !== undefined && data.showHidden !== null) {
        localStorage.setItem(EXPLORER_HIDDEN_KEY, String(data.showHidden));
      }
      if (data.fileSort != null) localStorage.setItem(EXPLORER_SORT_KEY, normalizeExplorerSort(data.fileSort));
      if (data.prefs) localStorage.setItem('shelldeck:prefs', data.prefs);
      onImported();
      onClose();
    } catch {
      alert('Invalid ShellDeck state file.');
    }
  };

  const selectStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 28px 7px 10px',
    borderRadius: 6,
    border: '1px solid var(--border)',
    backgroundColor: 'var(--bg-root)',
    backgroundImage:
      'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%238b949e\' stroke-width=\'2\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpolyline points=\'6 9 12 15 18 9\'/%3E%3C/svg%3E")',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    appearance: 'none',
    WebkitAppearance: 'none',
    color: 'var(--text-primary)',
    fontSize: 12.5,
    outline: 'none',
    cursor: 'pointer',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 150,
        background: 'rgba(5, 8, 12, 0.65)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: 'min(420px, calc(100vw - 24px))',
          maxHeight: 'calc(100vh - 24px)',
          overflowY: 'auto',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14 }}>
            <Settings size={15} color="var(--accent-blue)" /> Settings
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--bg-elevated)', padding: 12, borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: 0.4 }}>APPEARANCE</div>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10, alignItems: 'center', fontSize: 12.5 }}>
          <span style={{ color: 'var(--text-muted)' }}>Font Family</span>
          <select value={prefs.fontFamily} onChange={(e) => updatePref('fontFamily', e.target.value)} style={selectStyle}>
            <option value='"JetBrains Mono", "SF Mono", Menlo, monospace'>JetBrains Mono</option>
            <option value='"SF Mono", Menlo, monospace'>SF Mono</option>
            <option value='"Fira Code", monospace'>Fira Code</option>
            <option value='"Cascadia Code", monospace'>Cascadia Code</option>
            <option value='"Source Code Pro", monospace'>Source Code Pro</option>
            <option value='"IBM Plex Mono", monospace'>IBM Plex Mono</option>
            <option value='Menlo, Monaco, monospace'>Menlo</option>
          </select>

          <span style={{ color: 'var(--text-muted)' }}>Theme</span>
          <select value={prefs.theme} onChange={(e) => updatePref('theme', e.target.value as AppearancePrefs['theme'])} style={selectStyle}>
            <option value="wave">Wave Dark</option>
            <option value="midnight">Midnight Black</option>
            <option value="dracula">Dracula</option>
            <option value="tokyonight">Tokyo Night</option>
            <option value="nord">Nord</option>
            <option value="monokai">Monokai</option>
          </select>

          <span style={{ color: 'var(--text-muted)' }}>Accent Color</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {['#3fb950', '#58a6ff', '#a371f7', '#f0883e'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updatePref('accent', c)}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: c,
                  border: prefs.accent === c ? '2px solid #ffffff' : '2px solid transparent',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>

          <span style={{ color: 'var(--text-muted)' }}>File Icons</span>
          <select value={prefs.iconPack} onChange={(e) => updatePref('iconPack', e.target.value as AppearancePrefs['iconPack'])} style={selectStyle}>
            <option value="material">Material (Colorful Badges)</option>
            <option value="minimal">Minimal (Outline)</option>
          </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--bg-elevated)', padding: 12, borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: 0.4 }}>EDITOR</div>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10, alignItems: 'center', fontSize: 12.5 }}>
            <span style={{ color: 'var(--text-muted)' }}>Line Height</span>
            <input
              type="number"
              min={14}
              max={40}
              step={1}
              value={prefs.editorLineHeight ?? 22}
              onChange={(e) => updatePref('editorLineHeight', Number(e.target.value) || 22)}
              style={{
                width: '100%',
                padding: '6px 10px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg-root)',
                color: 'var(--text-primary)',
                fontSize: 12.5,
              }}
            />

            <span style={{ color: 'var(--text-muted)' }}>Letter Spacing</span>
            <input
              type="number"
              min={-1}
              max={4}
              step={0.1}
              value={prefs.editorLetterSpacing ?? 0.4}
              onChange={(e) => updatePref('editorLetterSpacing', Number(e.target.value))}
              style={{
                width: '100%',
                padding: '6px 10px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--bg-root)',
                color: 'var(--text-primary)',
                fontSize: 12.5,
              }}
            />

            <span style={{ color: 'var(--text-muted)' }}>Format on Save</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: 'var(--text-primary)' }}>
              <input
                type="checkbox"
                checked={prefs.formatOnSave ?? true}
                onChange={(e) => updatePref('formatOnSave', e.target.checked)}
              />
              <span>Prettify code when saving</span>
            </label>
          </div>
        </div>

        <MongoWorkspaceSettings token={token} onRestored={onImported} />

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, display: 'flex', gap: 8 }}>
          <button
            onClick={handleExport}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: 6,
              border: 'none',
              background: 'var(--accent)',
              color: '#0b0f14',
              fontWeight: 600,
              fontSize: 12.5,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Download size={14} /> Export State
          </button>

          <label
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: 6,
              border: '1px solid var(--border)',
              background: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              fontWeight: 600,
              fontSize: 12.5,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Upload size={14} /> Import State
            <input type="file" accept=".json,application/json" onChange={handleImport} style={{ display: 'none' }} />
          </label>
        </div>
      </div>
    </div>
  );
}
