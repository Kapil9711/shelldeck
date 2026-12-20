'use client';

import { Activity, BookOpen, FolderTree, GitBranch, Globe, KeyRound, Sparkles, Terminal } from 'lucide-react';

interface WidgetBarProps {
  showFiles: boolean;
  showGit: boolean;
  showContext: boolean;
  showRules: boolean;
  showBrowser: boolean;
  showSystem: boolean;
  onToggleFiles: () => void;
  onToggleGit: () => void;
  onToggleContext: () => void;
  onToggleRules: () => void;
  onToggleBrowser: () => void;
  onToggleSystem: () => void;
  onOpenSsh: () => void;
  onAddTerminal: () => void;
}

export function WidgetBar({
  showFiles,
  showGit,
  showContext,
  showRules,
  showBrowser,
  showSystem,
  onToggleFiles,
  onToggleGit,
  onToggleContext,
  onToggleRules,
  onToggleBrowser,
  onToggleSystem,
  onOpenSsh,
  onAddTerminal,
}: WidgetBarProps) {
  const btnStyle = (active = false): React.CSSProperties => ({
    width: 34,
    height: 34,
    borderRadius: 8,
    border: `1px solid ${active ? 'var(--accent)' : 'transparent'}`,
    background: active ? 'var(--bg-hover)' : 'transparent',
    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  });

  return (
    <aside
      style={{
        width: 46,
        background: 'var(--bg-panel)',
        borderLeft: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '10px 0',
        gap: 10,
      }}
    >
      <button onClick={onAddTerminal} title="Reset / Focus Terminal" style={btnStyle(true)}>
        <Terminal size={17} />
      </button>
      <button onClick={onToggleFiles} title="Toggle File Explorer" style={btnStyle(showFiles)}>
        <FolderTree size={17} />
      </button>
      <button onClick={onToggleGit} title="Toggle Git" style={btnStyle(showGit)}>
        <GitBranch size={17} />
      </button>
      <button onClick={onToggleContext} title="Toggle Shared AI Context" style={btnStyle(showContext)}>
        <Sparkles size={17} />
      </button>
      <button onClick={onToggleRules} title="Toggle Global AI Rules" style={btnStyle(showRules)}>
        <BookOpen size={17} />
      </button>
      <button onClick={onToggleBrowser} title="Toggle Web Browser" style={btnStyle(showBrowser)}>
        <Globe size={17} />
      </button>
      <button onClick={onOpenSsh} title="SSH Quick Connect (.pem)" style={btnStyle(false)}>
        <KeyRound size={17} />
      </button>
      <button onClick={onToggleSystem} title="Toggle System Monitor" style={btnStyle(showSystem)}>
        <Activity size={17} />
      </button>
    </aside>
  );
}
