'use client';

import { Activity, BookOpen, Box, Cpu, FolderTree, Globe, KeyRound, Settings, Smartphone, Sparkles, Terminal, Wifi } from 'lucide-react';

interface WidgetBarProps {
  showFiles: boolean;
  showContext: boolean;
  showRules: boolean;
  showBrowser: boolean;
  showProcesses: boolean;
  showNetwork: boolean;
  showSystem: boolean;
  onToggleFiles: () => void;
  onToggleContext: () => void;
  onToggleRules: () => void;
  onToggleBrowser: () => void;
  onToggleProcesses: () => void;
  onToggleNetwork: () => void;
  onToggleSystem: () => void;
  onOpenSsh: () => void;
  onOpenDocker: () => void;
  onOpenEmulators: () => void;
  onOpenSettings: () => void;
  onAddTerminal: () => void;
}

export function WidgetBar({
  showFiles,
  showContext,
  showRules,
  showBrowser,
  showProcesses,
  showNetwork,
  showSystem,
  onToggleFiles,
  onToggleContext,
  onToggleRules,
  onToggleBrowser,
  onToggleProcesses,
  onToggleNetwork,
  onToggleSystem,
  onOpenSsh,
  onOpenDocker,
  onOpenEmulators,
  onOpenSettings,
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
      <button onClick={onToggleContext} title="Toggle Shared AI Context" style={btnStyle(showContext)}>
        <Sparkles size={17} />
      </button>
      <button onClick={onToggleRules} title="Toggle Global AI Rules" style={btnStyle(showRules)}>
        <BookOpen size={17} />
      </button>
      <button onClick={onToggleBrowser} title="Toggle Web Browser" style={btnStyle(showBrowser)}>
        <Globe size={17} />
      </button>
      <button onClick={onToggleProcesses} title="Toggle Processes" style={btnStyle(showProcesses)}>
        <Cpu size={17} />
      </button>
      <button onClick={onToggleNetwork} title="Network & Open Ports" style={btnStyle(showNetwork)}>
        <Wifi size={17} />
      </button>
      <button onClick={onOpenSsh} title="SSH Quick Connect (.pem)" style={btnStyle(false)}>
        <KeyRound size={17} />
      </button>
      <button onClick={onOpenDocker} title="Docker Quick-Attach" style={btnStyle(false)}>
        <Box size={17} />
      </button>
      <button onClick={onOpenEmulators} title="Android Emulators" style={btnStyle(false)}>
        <Smartphone size={17} />
      </button>
      <button onClick={onToggleSystem} title="Toggle System Monitor" style={btnStyle(showSystem)}>
        <Activity size={17} />
      </button>
      <button onClick={onOpenSettings} title="Settings (Export / Import State)" style={btnStyle(false)}>
        <Settings size={17} />
      </button>
    </aside>
  );
}
