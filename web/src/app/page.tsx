'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Activity, BookOpen, Columns2, Cpu, FileDown, FileText, FolderOpen, FolderTree, GitBranch, Globe, Play, Rows2, Sparkles, Terminal, Wifi } from 'lucide-react';
import { TopBar, WorkspaceTab } from '@/shared/TopBar';
import { BlockFrame } from '@/shared/BlockFrame';
import { WidgetBar } from '@/shared/WidgetBar';
import { FileExplorer } from '@/features/files/FileExplorer';
import { FilePreview, PreviewData } from '@/features/files/FilePreview';
import { SshModal } from '@/features/ssh/SshModal';
import { SystemWidget } from '@/features/system/SystemWidget';
import { ProcessesPanel } from '@/features/system/ProcessesPanel';
import { NetworkPanel } from '@/features/system/NetworkPanel';
import { GitPanel } from '@/features/git/GitPanel';
import { ContextPanel } from '@/features/context/ContextPanel';
import { RulesPanel } from '@/features/context/RulesPanel';
import { BrowserPanel } from '@/features/browser/BrowserPanel';
import { ScriptsPanel } from '@/features/scripts/ScriptsPanel';
import { DockerModal } from '@/features/docker/DockerModal';
import { CommandPalette } from '@/shared/CommandPalette';
import { WorkspaceModal } from '@/shared/WorkspaceModal';
import { AppearancePrefs, DEFAULT_PREFS, SettingsModal } from '@/shared/SettingsModal';

const TerminalPane = dynamic(
  () => import('@/features/terminal/TerminalPane').then((m) => m.TerminalPane),
  { ssr: false }
);

interface FileExplorerPane {
  id: string;
  initialPath?: string;
}

type TermNode =
  | { type: 'leaf'; id: string }
  | { type: 'split'; direction: 'horizontal' | 'vertical'; ratio?: number; children: [TermNode, TermNode] };

function updateTermSplitRatio(node: TermNode, path: string, ratio: number): TermNode {
  if (node.type !== 'split') return node;
  if (!path) {
    return { ...node, ratio };
  }
  const [head, ...rest] = path.split('.');
  const nextPath = rest.join('.');
  if (head === '0') {
    return { ...node, children: [updateTermSplitRatio(node.children[0], nextPath, ratio), node.children[1]] };
  }
  return { ...node, children: [node.children[0], updateTermSplitRatio(node.children[1], nextPath, ratio)] };
}

function splitTermNode(node: TermNode, targetId: string, newId: string, direction: 'horizontal' | 'vertical'): TermNode {
  if (node.type === 'leaf') {
    if (node.id === targetId) {
      return { type: 'split', direction, children: [node, { type: 'leaf', id: newId }] };
    }
    return node;
  }
  return {
    ...node,
    children: [
      splitTermNode(node.children[0], targetId, newId, direction),
      splitTermNode(node.children[1], targetId, newId, direction),
    ],
  };
}

function removeTermNode(node: TermNode, targetId: string): TermNode | null {
  if (node.type === 'leaf') {
    return node.id === targetId ? null : node;
  }
  const left = removeTermNode(node.children[0], targetId);
  const right = removeTermNode(node.children[1], targetId);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

function countTermLeaves(node: TermNode): number {
  if (node.type === 'leaf') return 1;
  return countTermLeaves(node.children[0]) + countTermLeaves(node.children[1]);
}

function firstTermId(node: TermNode): string {
  return node.type === 'leaf' ? node.id : firstTermId(node.children[0]);
}

interface GitPaneItem {
  id: string;
  termId: string;
  folderName: string;
}

interface TabState extends WorkspaceTab {
  sshSession: { id: string; label: string } | null;
  termTree: TermNode;
  fileExplorers: FileExplorerPane[];
  gitPanes: GitPaneItem[];
  showContext: boolean;
  showRules: boolean;
  showBrowser: boolean;
  browserUrl?: string;
  showProcesses: boolean;
  showNetwork: boolean;
  scriptsTermId: string | null;
  showSystem: boolean;
  preview: PreviewData | null;
  openPreviews?: PreviewData[];
  maximizedBlock: string | null;
}

export default function HomePage() {
  const [token, setToken] = useState('');
  const [termCwds, setTermCwds] = useState<Record<string, string>>({});
  const [termMeta, setTermMeta] = useState<Record<string, { isGit: boolean; hasPackageJson: boolean }>>({});
  const [tabs, setTabs] = useState<TabState[]>([
    {
      id: 'tab-1',
      title: 'Tab 1',
      sshSession: null,
      termTree: { type: 'leaf', id: 'term-1' },
      fileExplorers: [{ id: 'files-1' }],
      gitPanes: [],
      showContext: false,
      showRules: false,
      showBrowser: false,
      showProcesses: false,
      showNetwork: false,
      scriptsTermId: null,
      showSystem: false,
      preview: null,
      maximizedBlock: null,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [showSshModal, setShowSshModal] = useState(false);
  const [showDockerModal, setShowDockerModal] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [findExplorer, setFindExplorer] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<AppearancePrefs>(DEFAULT_PREFS);
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string; password?: string; state: Record<string, unknown> }>>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('home');
  const [dockerSession, setDockerSession] = useState<{ id: string; name: string } | null>(null);
  const [confirmDuplicateGit, setConfirmDuplicateGit] = useState<{ termId: string; folderName: string } | null>(null);
  const [activeBlock, setActiveBlock] = useState<string>('term-1');

  const [filesWidth, setFilesWidth] = useState(270);
  const [previewWidth, setPreviewWidth] = useState(360);
  const [gitWidth, setGitWidth] = useState(280);
  const [contextWidth, setContextWidth] = useState(300);
  const [rulesWidth, setRulesWidth] = useState(320);
  const [browserWidth, setBrowserWidth] = useState(420);
  const [processesWidth, setProcessesWidth] = useState(340);
  const [scriptsWidth, setScriptsWidth] = useState(280);
  const [systemWidth, setSystemWidth] = useState(240);
  const [hydrated, setHydrated] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [paneOrder, setPaneOrder] = useState<Array<'terminal' | 'preview' | 'files' | 'git' | 'context' | 'rules' | 'browser' | 'processes' | 'scripts' | 'system'>>([
    'scripts',
    'terminal',
    'preview',
    'files',
    'git',
    'context',
    'rules',
    'browser',
    'processes',
    'system',
  ]);
  const dragPaneRef = useRef<'terminal' | 'preview' | 'files' | 'git' | 'context' | 'rules' | 'browser' | 'processes' | 'scripts' | 'system' | null>(null);
  const draggingRef = useRef<{ target: 'files' | 'preview' | 'git' | 'context' | 'rules' | 'browser' | 'processes' | 'scripts' | 'system'; startX: number; startW: number; sign: 1 | -1 } | null>(null);

  const movePane = (target: 'terminal' | 'preview' | 'files' | 'git' | 'context' | 'rules' | 'browser' | 'processes' | 'scripts' | 'system') => {
    const src = dragPaneRef.current;
    dragPaneRef.current = null;
    if (!src || src === target) return;
    setPaneOrder((prev) => {
      const next = prev.filter((p) => p !== src);
      const idx = next.indexOf(target);
      next.splice(idx, 0, src);
      return next;
    });
  };

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const visibleExplorers = activeTab.fileExplorers.filter((pane) => !activeTab.maximizedBlock || activeTab.maximizedBlock === pane.id);
  const shortcutExplorer = visibleExplorers.find((pane) => pane.id === activeBlock) ?? visibleExplorers[0];
  const shortcutBlocked = Boolean(activeTab.preview || activeTab.showNetwork || activeTab.showProcesses ||
    showPalette || showWorkspaceModal || showSshModal || showDockerModal || showSettingsModal);

  useEffect(() => {
    function handleFindShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey ||
          (event.code !== 'KeyP' && event.key.toLowerCase() !== 'p')) return;
      // Reserve the shortcut even when there is no explorer ready to open.
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !shortcutBlocked && !document.querySelector('dialog[open]') && shortcutExplorer) {
        setFindExplorer(shortcutExplorer.id);
      }
    }
    window.addEventListener('keydown', handleFindShortcut, true);
    return () => window.removeEventListener('keydown', handleFindShortcut, true);
  }, [shortcutExplorer, shortcutBlocked]);

  const updateActiveTab = (patch: Partial<TabState>) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, ...patch } : t)));
  };

  useEffect(() => {
    try {
      const savedPrefs = localStorage.getItem('shelldeck:prefs');
      if (savedPrefs) setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(savedPrefs) });
    } catch {}
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', prefs.accent);
    if (prefs.theme === 'midnight') {
      root.style.setProperty('--bg-root', '#05070a');
      root.style.setProperty('--bg-panel', '#0c1016');
    } else if (prefs.theme === 'dracula') {
      root.style.setProperty('--bg-root', '#191a21');
      root.style.setProperty('--bg-panel', '#21222c');
    } else if (prefs.theme === 'tokyonight') {
      root.style.setProperty('--bg-root', '#1a1b26');
      root.style.setProperty('--bg-panel', '#24283b');
    } else if (prefs.theme === 'nord') {
      root.style.setProperty('--bg-root', '#242933');
      root.style.setProperty('--bg-panel', '#2e3440');
    } else if (prefs.theme === 'monokai') {
      root.style.setProperty('--bg-root', '#1e1f1c');
      root.style.setProperty('--bg-panel', '#272822');
    } else {
      root.style.setProperty('--bg-root', '#0b0f14');
      root.style.setProperty('--bg-panel', '#11161d');
    }
    if (!hydrated) return;
    try {
      localStorage.setItem('shelldeck:prefs', JSON.stringify(prefs));
    } catch {}
  }, [hydrated, prefs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowPalette((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onTabSwitch = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.metaKey || e.altKey || tabs.length <= 1) return;
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        const next = tabs[(idx + 1) % tabs.length];
        if (next) setActiveTabId(next.id);
      } else if (e.key.toLowerCase() === 'q' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        if (prev) setActiveTabId(prev.id);
      }
    };
    window.addEventListener('keydown', onTabSwitch, true);
    return () => window.removeEventListener('keydown', onTabSwitch, true);
  }, [tabs, activeTabId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get('token') || '');
    try {
      const savedAll = localStorage.getItem('shelldeck:workspaces');
      if (savedAll) {
        const parsed = JSON.parse(savedAll);
        if (Array.isArray(parsed.list) && parsed.list.length > 0) {
          setWorkspaces(parsed.list);
          const targetId = parsed.activeId || parsed.list[0].id;
          setActiveWorkspaceId(targetId);
          const activeWs = parsed.list.find((w: { id: string }) => w.id === targetId) || parsed.list[0];
          const data = activeWs.state || {};
          if (Array.isArray(data.tabs) && data.tabs.length > 0) {
            setTabs(
              data.tabs.map((t: TabState & { terminalIds?: string[] }) => ({
                ...t,
                sshSession: null,
                termTree: t.termTree || { type: 'leaf', id: t.terminalIds?.[0] || 'term-1' },
                gitPanes: Array.isArray(t.gitPanes) ? t.gitPanes : [],
              }))
            );
          }
          if (data.activeTabId) setActiveTabId(data.activeTabId);
          if (Array.isArray(data.paneOrder)) setPaneOrder(data.paneOrder);
          if (typeof data.filesWidth === 'number') setFilesWidth(data.filesWidth);
          if (typeof data.previewWidth === 'number') setPreviewWidth(data.previewWidth);
          if (typeof data.gitWidth === 'number') setGitWidth(data.gitWidth);
          if (typeof data.contextWidth === 'number') setContextWidth(data.contextWidth);
          if (typeof data.browserWidth === 'number') setBrowserWidth(data.browserWidth);
          if (typeof data.systemWidth === 'number') setSystemWidth(data.systemWidth);
          setHydrated(true);
          return;
        }
      }

      // Migrate legacy shelldeck:workspace into "home" workspace
      const legacy = localStorage.getItem('shelldeck:workspace');
      if (legacy) {
        const data = JSON.parse(legacy);
        const homeWs = { id: 'home', name: 'home', state: data };
        setWorkspaces([homeWs]);
        setActiveWorkspaceId('home');
        if (Array.isArray(data.tabs) && data.tabs.length > 0) {
          setTabs(
            data.tabs.map((t: TabState & { terminalIds?: string[] }) => ({
              ...t,
              sshSession: null,
              termTree: t.termTree || { type: 'leaf', id: t.terminalIds?.[0] || 'term-1' },
              gitPanes: Array.isArray(t.gitPanes) ? t.gitPanes : [],
            }))
          );
        }
        if (data.activeTabId) setActiveTabId(data.activeTabId);
      } else {
        setWorkspaces([{ id: 'home', name: 'home', state: {} }]);
        setActiveWorkspaceId('home');
        setShowWorkspaceModal(true);
      }
    } catch {
      // Ignore corrupt storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const currentState = {
        tabs: tabs.map((t) => ({ ...t, sshSession: null })),
        activeTabId,
        paneOrder,
        filesWidth,
        previewWidth,
        gitWidth,
        contextWidth,
        browserWidth,
        systemWidth,
      };
      const updated = workspaces.some((w) => w.id === activeWorkspaceId)
        ? workspaces.map((w) => (w.id === activeWorkspaceId ? { ...w, state: currentState } : w))
        : [...workspaces, { id: activeWorkspaceId, name: activeWorkspaceId, state: currentState }];
      localStorage.setItem(
        'shelldeck:workspaces',
        JSON.stringify({ activeId: activeWorkspaceId, list: updated })
      );
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, activeWorkspaceId, workspaces, tabs, activeTabId, paneOrder, filesWidth, previewWidth, gitWidth, contextWidth, browserWidth, systemWidth]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      if (e.buttons === 0) {
        draggingRef.current = null;
        setIsDragging(false);
        document.body.style.cursor = '';
        return;
      }
      const { target, startX, startW, sign } = draggingRef.current;
      const maxW = Math.max(140, window.innerWidth - 80);
      const next = Math.max(140, Math.min(maxW, startW + (e.clientX - startX) * sign));
      if (target === 'files') setFilesWidth(next);
      else if (target === 'preview') setPreviewWidth(next);
      else if (target === 'git') setGitWidth(next);
      else if (target === 'context') setContextWidth(next);
      else if (target === 'rules') setRulesWidth(next);
      else if (target === 'browser') setBrowserWidth(next);
      else if (target === 'processes') setProcessesWidth(next);
      else if (target === 'scripts') setScriptsWidth(next);
      else if (target === 'system') setSystemWidth(next);
    };
    const onUp = () => {
      draggingRef.current = null;
      setIsDragging(false);
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const startResize = (target: 'files' | 'preview' | 'git' | 'context' | 'rules' | 'browser' | 'processes' | 'scripts' | 'system', e: React.MouseEvent, sign: 1 | -1) => {
    e.preventDefault();
    const widthMap = { files: filesWidth, preview: previewWidth, git: gitWidth, context: contextWidth, rules: rulesWidth, browser: browserWidth, processes: processesWidth, scripts: scriptsWidth, system: systemWidth };
    draggingRef.current = {
      target,
      startX: e.clientX,
      startW: widthMap[target],
      sign,
    };
    setIsDragging(true);
    document.body.style.cursor = 'col-resize';
  };

  const handleNewTab = () => {
    const num = tabs.length + 1;
    const id = `tab-${Date.now()}`;
    setTabs((prev) => [
      ...prev,
      {
        id,
        title: `Tab ${num}`,
        sshSession: null,
        termTree: { type: 'leaf', id: `term-${Date.now()}` },
        fileExplorers: [],
        gitPanes: [],
        showContext: false,
        showRules: false,
        showBrowser: false,
        showProcesses: false,
        showNetwork: false,
        scriptsTermId: null,
        showSystem: false,
        preview: null,
        maximizedBlock: null,
      },
    ]);
    setActiveTabId(id);
    setActiveBlock('terminal');
  };

  const handleCloseTab = (id: string) => {
    if (tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (activeTabId === id) {
      setActiveTabId(next[next.length - 1].id);
    }
  };

  useEffect(() => {
    if (!token || !activeTab) return;
    const collectIds = (n: TermNode): string[] =>
      n.type === 'leaf' ? [n.id] : [...collectIds(n.children[0]), ...collectIds(n.children[1])];

    const refreshMeta = async () => {
      if (activeTab.sshSession) return;
      const ids = collectIds(activeTab.termTree);
      const updates: Record<string, { isGit: boolean; hasPackageJson: boolean }> = {};
      await Promise.all(
        ids.map(async (id) => {
          try {
            const res = await fetch(
              `/api/terminal/status?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(id)}`
            );
            if (res.ok) {
              const d = await res.json();
              updates[id] = { isGit: Boolean(d.isGit), hasPackageJson: Boolean(d.hasPackageJson) };
            }
          } catch {
            // Ignore
          }
        })
      );
      setTermMeta((prev) => ({ ...prev, ...updates }));
    };

    refreshMeta();
    const timer = setInterval(refreshMeta, 3000);
    return () => clearInterval(timer);
  }, [token, activeTab]);

  const handleSplitTerminal = async (sourceTermId: string, direction: 'horizontal' | 'vertical') => {
    const newId = `term-${Date.now()}`;
    if (token && activeTab.sshSession) {
      const sshPath = activeTab.fileExplorers[0]?.initialPath;
      if (sshPath) {
        setTermCwds((prev) => ({ ...prev, [newId]: sshPath }));
      }
    } else if (token && !activeTab.sshSession) {
      try {
        const res = await fetch(
          `/api/terminal/cwd?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(sourceTermId)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data.cwd) {
            setTermCwds((prev) => ({ ...prev, [newId]: data.cwd }));
          }
        }
      } catch {
        // Fallback
      }
    }
    updateActiveTab({
      termTree: splitTermNode(activeTab.termTree, sourceTermId, newId, direction),
    });
  };

  const handleOpenGitForTerminal = async (termId: string) => {
    let folderName = 'repo';
    if (token && !activeTab.sshSession) {
      try {
        const res = await fetch(
          `/api/terminal/cwd?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(termId)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data.cwd) {
            folderName = data.cwd.split('/').filter(Boolean).pop() || data.cwd;
          }
        }
      } catch {
        // Fallback
      }
    }
    if (activeTab.gitPanes.some((gp) => gp.folderName === folderName)) {
      setConfirmDuplicateGit({ termId, folderName });
      return;
    }
    updateActiveTab({
      gitPanes: [...activeTab.gitPanes, { id: `git-${Date.now()}`, termId, folderName }],
      maximizedBlock: null,
    });
    setActiveBlock('git');
  };

  const handleOpenFilesForTerminal = async (termId: string) => {
    let initialPath: string | undefined;
    if (token && !activeTab.sshSession) {
      try {
        const res = await fetch(
          `/api/terminal/cwd?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(termId)}`
        );
        if (res.ok) {
          const data = await res.json();
          initialPath = data.cwd;
        }
      } catch {
        // Fallback to default
      }
    }
    const id = `files-${Date.now()}`;
    updateActiveTab({
      fileExplorers: [...activeTab.fileExplorers, { id, initialPath }],
      maximizedBlock: null,
    });
    setActiveBlock(id);
  };

  const toggleFiles = () => {
    if (activeTab.fileExplorers.length) {
      const maximized = activeTab.fileExplorers.some(({ id }) => id === activeTab.maximizedBlock);
      updateActiveTab({ fileExplorers: [], ...(maximized ? { maximizedBlock: null } : {}) });
      return;
    }
    const id = `files-${Date.now()}`;
    updateActiveTab({ fileExplorers: [{ id }], maximizedBlock: null });
    setActiveBlock(id);
  };

  const openFilePreview = async (filePath: string, sudo = false) => {
    if (!token) return;
    const candidates = [filePath];
    if (!/\.[a-zA-Z0-9]+$/.test(filePath)) {
      candidates.push(
        `${filePath}.ts`,
        `${filePath}.tsx`,
        `${filePath}.js`,
        `${filePath}.jsx`,
        `${filePath}.mjs`,
        `${filePath}/index.ts`,
        `${filePath}/index.tsx`,
        `${filePath}/index.js`
      );
    }
    let data: PreviewData | null = null;
    let lastError = 'Could not open the file.';
    for (const candidate of candidates) {
      const params = new URLSearchParams({ token, path: candidate });
      if (activeTab.sshSession) {
        params.set('sshId', activeTab.sshSession.id);
        if (sudo) params.set('sudo', 'true');
      }
      const res = await fetch(`/api/files/preview?${params.toString()}`);
      const json = await res.json();
      if (res.ok) {
        data = json;
        break;
      }
      lastError = json.error || lastError;
      if (candidate === filePath && res.status === 403) break;
    }
    if (!data) throw new Error(lastError);
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTab.id) return t;
        const existing = t.openPreviews || (t.preview ? [t.preview] : []);
        const exists = existing.some((p) => p.path === data!.path);
        const nextOpen = exists
          ? existing.map((p) => (p.path === data!.path ? data! : p))
          : [...existing, data!];
        return { ...t, preview: data, openPreviews: nextOpen };
      })
    );
    setActiveBlock('preview');
  };

  const handleSelectFile = (filePath: string) => {
    void openFilePreview(filePath).catch(() => {});
  };

  const handleOpenAiDoc = async (termId: string, filename: 'GEMINI.md' | 'AGENTS.md') => {
    if (!token) return;
    let cwd: string | undefined;
    try {
      const cwdRes = await fetch(
        `/api/terminal/cwd?token=${encodeURIComponent(token)}&termId=${encodeURIComponent(termId)}`
      );
      if (cwdRes.ok) cwd = (await cwdRes.json()).cwd;
    } catch {
      // Fallback
    }
    const res = await fetch(`/api/files/ensure-ai-doc?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cwd, filename }),
    });
    if (res.ok) {
      updateActiveTab({ preview: await res.json(), maximizedBlock: null });
      setActiveBlock('preview');
    }
  };

  const resizerStyle: React.CSSProperties = {
    width: 6,
    cursor: 'col-resize',
    background: 'transparent',
    flexShrink: 0,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg-root)' }}>
      {isDragging && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, cursor: 'col-resize' }} />
      )}
      <TopBar
        token={token}
        tabs={tabs}
        activeTabId={activeTab.id}
        connectionLabel={activeTab.sshSession ? activeTab.sshSession.label : 'local'}
        isSsh={Boolean(activeTab.sshSession)}
        showFiles={activeTab.fileExplorers.length > 0}
        onSelectTab={setActiveTabId}
        onNewTab={handleNewTab}
        onRenameTab={(id, title) =>
          setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)))
        }
        onCloseTab={handleCloseTab}
        onReorderTabs={(fromId, toId) =>
          setTabs((prev) => {
            const fromIdx = prev.findIndex((t) => t.id === fromId);
            const toIdx = prev.findIndex((t) => t.id === toId);
            if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, moved);
            return next;
          })
        }
        onToggleFiles={toggleFiles}
        onOpenSsh={() => setShowSshModal(true)}
        onResetLocal={() => updateActiveTab({ sshSession: null, preview: null })}
      />

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <main style={{ flex: 1, display: 'flex', padding: 8, gap: 4, overflow: 'hidden' }}>
          {tabs.map((tabItem) => {
            const isCurrentTab = tabItem.id === activeTab.id;
            return (
              <div
                key={tabItem.id}
                style={{
                  flex: 1,
                  display: isCurrentTab ? 'flex' : 'none',
                  gap: 4,
                  overflow: 'hidden',
                  minWidth: 0,
                  height: '100%',
                }}
              >
                {(() => {
                  const activeTab = tabItem;
                  return paneOrder.map((paneType) => {
            if (paneType === 'terminal' && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'terminal')) {
              const totalLeaves = countTermLeaves(activeTab.termTree);
              const renderTermNode = (node: TermNode, path = ''): React.ReactNode => {
                if (node.type === 'split') {
                  const isVertical = node.direction === 'vertical';
                  const ratio = typeof node.ratio === 'number' ? Math.max(0.15, Math.min(0.85, node.ratio)) : 0.5;
                  const startSplitDrag = (e: React.MouseEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const container = e.currentTarget.parentElement;
                    if (!container) return;
                    const rect = container.getBoundingClientRect();
                    const size = isVertical ? rect.height : rect.width;
                    if (size <= 0) return;
                    setIsDragging(true);
                    document.body.style.cursor = isVertical ? 'row-resize' : 'col-resize';
                    const onMove = (ev: MouseEvent) => {
                      const pos = isVertical ? ev.clientY - rect.top : ev.clientX - rect.left;
                      const nextRatio = Math.max(0.15, Math.min(0.85, pos / size));
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.id === activeTab.id
                            ? { ...t, termTree: updateTermSplitRatio(t.termTree, path, nextRatio) }
                            : t
                        )
                      );
                    };
                    const onUp = () => {
                      setIsDragging(false);
                      document.body.style.cursor = '';
                      window.removeEventListener('mousemove', onMove);
                      window.removeEventListener('mouseup', onUp);
                    };
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', onUp);
                  };
                  return (
                    <div
                      style={{
                        flex: 1,
                        minWidth: 100,
                        minHeight: 80,
                        height: '100%',
                        width: '100%',
                        display: 'flex',
                        flexDirection: isVertical ? 'column' : 'row',
                      }}
                    >
                      <div style={{ flex: ratio, minWidth: 100, minHeight: 80, display: 'flex', overflow: 'hidden' }}>
                        {renderTermNode(node.children[0], path ? `${path}.0` : '0')}
                      </div>
                      <div
                        onMouseDown={startSplitDrag}
                        title={isVertical ? 'Drag to resize height' : 'Drag to resize width'}
                        style={{
                          width: isVertical ? '100%' : 6,
                          height: isVertical ? 6 : '100%',
                          flexShrink: 0,
                          cursor: isVertical ? 'row-resize' : 'col-resize',
                          background: 'transparent',
                        }}
                      />
                      <div style={{ flex: 1 - ratio, minWidth: 100, minHeight: 80, display: 'flex', overflow: 'hidden' }}>
                        {renderTermNode(node.children[1], path ? `${path}.1` : '1')}
                      </div>
                    </div>
                  );
                }
                const termId = node.id;
                return (
                  <div key={termId} style={{ flex: 1, minWidth: 100, minHeight: 80, height: '100%' }}>
                    <BlockFrame
                      title="Terminal"
                      badge={activeTab.sshSession ? activeTab.sshSession.label : 'local'}
                      icon={<Terminal size={13} color="var(--accent)" />}
                      active={activeBlock === termId}
                      maximized={activeTab.maximizedBlock === 'terminal'}
                      draggableHeader
                      onHeaderDragStart={() => {
                        dragPaneRef.current = 'terminal';
                      }}
                      onHeaderDrop={() => movePane('terminal')}
                      headerActions={
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                          <button
                            onClick={() => handleSplitTerminal(termId, 'horizontal')}
                            title="Split Right (Vertical Divider)"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 3,
                              display: 'flex',
                            }}
                          >
                            <Columns2 size={13} />
                          </button>
                          <button
                            onClick={() => handleSplitTerminal(termId, 'vertical')}
                            title="Split Down (Horizontal Divider)"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 3,
                              display: 'flex',
                            }}
                          >
                            <Rows2 size={13} />
                          </button>
                          {termMeta[termId]?.hasPackageJson && (
                            <button
                              onClick={() => {
                                setPaneOrder((prev) => ['scripts', ...prev.filter((p) => p !== 'scripts')]);
                                updateActiveTab({ scriptsTermId: termId, maximizedBlock: null });
                                setActiveBlock('scripts');
                              }}
                              title="Open package.json Scripts for this terminal"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--accent)',
                                cursor: 'pointer',
                                padding: 3,
                                display: 'flex',
                              }}
                            >
                              <Play size={13} />
                            </button>
                          )}
                          {termMeta[termId]?.isGit && (
                            <button
                              onClick={() => handleOpenGitForTerminal(termId)}
                              title="Open Git panel for this terminal"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--accent)',
                                cursor: 'pointer',
                                padding: 3,
                                display: 'flex',
                              }}
                            >
                              <GitBranch size={13} />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              window.dispatchEvent(new CustomEvent(`shelldeck:export-log-${termId}`));
                              updateActiveTab({ showContext: true });
                            }}
                            title="Compress & Save Terminal Log to AI Context"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--accent-blue)',
                              cursor: 'pointer',
                              padding: 3,
                              display: 'flex',
                            }}
                          >
                            <FileDown size={13} />
                          </button>
                          <button
                            onClick={() => handleOpenFilesForTerminal(termId)}
                            title="Open new File Explorer in this terminal's folder"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 3,
                              display: 'flex',
                            }}
                          >
                            <FolderOpen size={13} />
                          </button>
                        </div>
                      }
                      onFocus={() => setActiveBlock(termId)}
                      onToggleMaximize={() =>
                        updateActiveTab({
                          maximizedBlock: activeTab.maximizedBlock === 'terminal' ? null : 'terminal',
                        })
                      }
                      onClose={
                        totalLeaves > 1
                          ? () => {
                              const nextTree = removeTermNode(activeTab.termTree, termId);
                              if (nextTree) updateActiveTab({ termTree: nextTree });
                            }
                          : undefined
                      }
                    >
                      <TerminalPane
                        key={`${termId}-${activeTab.sshSession?.id || dockerSession?.id || 'local'}`}
                        token={token}
                        termId={termId}
                        sshId={activeTab.sshSession?.id || null}
                        dockerId={dockerSession?.id || null}
                        initialCwd={termCwds[termId]}
                      />
                    </BlockFrame>
                  </div>
                );
              };

              return (
                <div
                  key="terminal-group"
                  style={{
                    flex: 1,
                    minWidth: 100,
                    height: '100%',
                    display: 'flex',
                  }}
                >
                  {renderTermNode(activeTab.termTree)}
                </div>
              );
            }

            if (paneType === 'preview' && activeTab.preview && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'preview')) {
              const isMax = activeTab.maximizedBlock === 'preview';
              const isLeft = paneOrder.indexOf('preview') < paneOrder.indexOf('terminal');
              return (
                <div
                  key="preview-group"
                  style={{
                    display: 'flex',
                    height: '100%',
                    flexShrink: isMax ? 1 : 0,
                    flex: isMax ? 1 : undefined,
                    width: isMax ? '100%' : undefined,
                  }}
                >
                  {!isMax && !isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('preview', e, -1)} />
                  )}
                  <div
                    style={{
                      width: isMax ? '100%' : previewWidth,
                      flex: isMax ? 1 : undefined,
                      flexShrink: isMax ? 1 : 0,
                      height: '100%',
                    }}
                  >
                    <BlockFrame
                      title={activeTab.preview.name}
                      icon={<FileText size={13} color="var(--accent-blue)" />}
                      active={activeBlock === 'preview'}
                      maximized={activeTab.maximizedBlock === 'preview'}
                      draggableHeader
                      onHeaderDragStart={() => {
                        dragPaneRef.current = 'preview';
                      }}
                      onHeaderDrop={() => movePane('preview')}
                      onFocus={() => setActiveBlock('preview')}
                      onToggleMaximize={() =>
                        updateActiveTab({
                          maximizedBlock: activeTab.maximizedBlock === 'preview' ? null : 'preview',
                        })
                      }
                      onClose={() =>
                        updateActiveTab({
                          preview: null,
                          maximizedBlock: activeTab.maximizedBlock === 'preview' ? null : activeTab.maximizedBlock,
                        })
                      }
                    >
                      <FilePreview
                        preview={activeTab.preview}
                        token={token}
                        onClose={() => updateActiveTab({ preview: null })}
                        onUpdated={(next) => updateActiveTab({ preview: next })}
                      />
                    </BlockFrame>
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('preview', e, 1)} />
                  )}
                </div>
              );
            }

            if (paneType === 'files') {
              const isLeft = paneOrder.indexOf('files') < paneOrder.indexOf('terminal');
              return activeTab.fileExplorers.map((pane) => {
                if (activeTab.maximizedBlock && activeTab.maximizedBlock !== pane.id) return null;
                const isMax = activeTab.maximizedBlock === pane.id;
                return (
                  <div
                    key={pane.id}
                    style={{
                      display: 'flex',
                      height: '100%',
                      flexShrink: isMax ? 1 : 0,
                      flex: isMax ? 1 : undefined,
                      width: isMax ? '100%' : undefined,
                    }}
                  >
                    {!isMax && !isLeft && (
                      <div style={resizerStyle} onMouseDown={(e) => startResize('files', e, -1)} />
                    )}
                    <div
                      style={{
                        width: isMax ? '100%' : filesWidth,
                        flex: isMax ? 1 : undefined,
                        flexShrink: isMax ? 1 : 0,
                        height: '100%',
                      }}
                    >
                      <BlockFrame
                        title="Files"
                        badge={activeTab.sshSession ? 'sftp' : 'local'}
                        icon={<FolderTree size={13} color="var(--accent-blue)" />}
                        active={activeBlock === pane.id}
                        maximized={activeTab.maximizedBlock === pane.id}
                        draggableHeader
                        onHeaderDragStart={() => {
                          dragPaneRef.current = 'files';
                        }}
                        onHeaderDrop={() => movePane('files')}
                        onFocus={() => setActiveBlock(pane.id)}
                        onToggleMaximize={() =>
                          updateActiveTab({
                            maximizedBlock: activeTab.maximizedBlock === pane.id ? null : pane.id,
                          })
                        }
                        onClose={() =>
                          updateActiveTab({
                            fileExplorers: activeTab.fileExplorers.filter((f) => f.id !== pane.id),
                            maximizedBlock: activeTab.maximizedBlock === pane.id ? null : activeTab.maximizedBlock,
                          })
                        }
                      >
                        <FileExplorer
                          token={token}
                          sshId={activeTab.sshSession?.id || null}
                          initialPath={pane.initialPath}
                          mode={pane.initialPath ? 'tree' : 'browser'}
                          findRequested={findExplorer === pane.id && !shortcutBlocked}
                          onFindHandled={() => setFindExplorer(null)}
                          onFocus={() => setActiveBlock(pane.id)}
                          onSelectFile={openFilePreview}
                        />
                    </BlockFrame>
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('files', e, 1)} />
                  )}
                </div>
                );
              });
            }

            if (paneType === 'git' && activeTab.gitPanes.length > 0 && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'git')) {
              const isMax = activeTab.maximizedBlock === 'git';
              const isLeft = paneOrder.indexOf('git') < paneOrder.indexOf('terminal');
              return (
                <div
                  key="git-group"
                  style={{
                    display: 'flex',
                    height: '100%',
                    flexShrink: isMax ? 1 : 0,
                    flex: isMax ? 1 : undefined,
                    width: isMax ? '100%' : undefined,
                  }}
                >
                  {!isMax && !isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('git', e, -1)} />
                  )}
                  <div
                    style={{
                      width: isMax ? '100%' : gitWidth,
                      flex: isMax ? 1 : undefined,
                      flexShrink: isMax ? 1 : 0,
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {activeTab.gitPanes.map((gp) => (
                      <div key={gp.id} style={{ flex: 1, minHeight: 120, height: '100%' }}>
                        <BlockFrame
                          title={`Git (${gp.folderName})`}
                          icon={<GitBranch size={13} color="var(--accent)" />}
                          active={activeBlock === 'git'}
                          maximized={isMax}
                          draggableHeader
                          onHeaderDragStart={() => {
                            dragPaneRef.current = 'git';
                          }}
                          onHeaderDrop={() => movePane('git')}
                          onFocus={() => setActiveBlock('git')}
                          onToggleMaximize={() =>
                            updateActiveTab({
                              maximizedBlock: isMax ? null : 'git',
                            })
                          }
                          onClose={() =>
                            updateActiveTab({
                              gitPanes: activeTab.gitPanes.filter((item) => item.id !== gp.id),
                              maximizedBlock: isMax ? null : activeTab.maximizedBlock,
                            })
                          }
                        >
                          <GitPanel
                            token={token}
                            termId={gp.termId}
                            onOpenFile={handleSelectFile}
                          />
                        </BlockFrame>
                      </div>
                    ))}
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('git', e, 1)} />
                  )}
                </div>
              );
            }

            if (paneType === 'context' && activeTab.showContext && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'context')) {
              const isMax = activeTab.maximizedBlock === 'context';
              const isLeft = paneOrder.indexOf('context') < paneOrder.indexOf('terminal');
              return (
                <div
                  key="context-group"
                  style={{
                    display: 'flex',
                    height: '100%',
                    flexShrink: isMax ? 1 : 0,
                    flex: isMax ? 1 : undefined,
                    width: isMax ? '100%' : undefined,
                  }}
                >
                  {!isMax && !isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('context', e, -1)} />
                  )}
                  <div
                    style={{
                      width: isMax ? '100%' : contextWidth,
                      flex: isMax ? 1 : undefined,
                      flexShrink: isMax ? 1 : 0,
                      height: '100%',
                    }}
                  >
                    <BlockFrame
                      title="AI Context"
                      icon={<Sparkles size={13} color="var(--accent-blue)" />}
                      active={activeBlock === 'context'}
                      maximized={isMax}
                      draggableHeader
                      onHeaderDragStart={() => {
                        dragPaneRef.current = 'context';
                      }}
                      onHeaderDrop={() => movePane('context')}
                      onFocus={() => setActiveBlock('context')}
                      onToggleMaximize={() =>
                        updateActiveTab({
                          maximizedBlock: isMax ? null : 'context',
                        })
                      }
                      onClose={() =>
                        updateActiveTab({
                          showContext: false,
                          maximizedBlock: isMax ? null : activeTab.maximizedBlock,
                        })
                      }
                    >
                      <ContextPanel token={token} sshId={activeTab.sshSession?.id || null} />
                    </BlockFrame>
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('context', e, 1)} />
                  )}
                </div>
              );
            }

            if (paneType === 'rules' && activeTab.showRules && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'rules')) {
              const isMax = activeTab.maximizedBlock === 'rules';
              const isLeft = paneOrder.indexOf('rules') < paneOrder.indexOf('terminal');
              return (
                <div
                  key="rules-group"
                  style={{
                    display: 'flex',
                    height: '100%',
                    flexShrink: isMax ? 1 : 0,
                    flex: isMax ? 1 : undefined,
                    width: isMax ? '100%' : undefined,
                  }}
                >
                  {!isMax && !isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('rules', e, -1)} />
                  )}
                  <div
                    style={{
                      width: isMax ? '100%' : rulesWidth,
                      flex: isMax ? 1 : undefined,
                      flexShrink: isMax ? 1 : 0,
                      height: '100%',
                    }}
                  >
                    <BlockFrame
                      title="Global AI Rules"
                      icon={<BookOpen size={13} color="var(--accent)" />}
                      active={activeBlock === 'rules'}
                      maximized={isMax}
                      draggableHeader
                      onHeaderDragStart={() => {
                        dragPaneRef.current = 'rules';
                      }}
                      onHeaderDrop={() => movePane('rules')}
                      onFocus={() => setActiveBlock('rules')}
                      onToggleMaximize={() =>
                        updateActiveTab({
                          maximizedBlock: isMax ? null : 'rules',
                        })
                      }
                      onClose={() =>
                        updateActiveTab({
                          showRules: false,
                          maximizedBlock: isMax ? null : activeTab.maximizedBlock,
                        })
                      }
                    >
                      <RulesPanel token={token} sshId={activeTab.sshSession?.id || null} />
                    </BlockFrame>
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('rules', e, 1)} />
                  )}
                </div>
              );
            }

            if (paneType === 'browser' && activeTab.showBrowser && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'browser')) {
              const isMax = activeTab.maximizedBlock === 'browser';
              const isLeft = paneOrder.indexOf('browser') < paneOrder.indexOf('terminal');
              return (
                <div
                  key="browser-group"
                  style={{
                    display: 'flex',
                    height: '100%',
                    flexShrink: isMax ? 1 : 0,
                    flex: isMax ? 1 : undefined,
                    width: isMax ? '100%' : undefined,
                  }}
                >
                  {!isMax && !isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('browser', e, -1)} />
                  )}
                  <div
                    style={{
                      width: isMax ? '100%' : browserWidth,
                      flex: isMax ? 1 : undefined,
                      flexShrink: isMax ? 1 : 0,
                      height: '100%',
                    }}
                  >
                    <BlockFrame
                      title="Browser"
                      icon={<Globe size={13} color="var(--accent-blue)" />}
                      active={activeBlock === 'browser'}
                      maximized={isMax}
                      draggableHeader
                      onHeaderDragStart={() => {
                        dragPaneRef.current = 'browser';
                      }}
                      onHeaderDrop={() => movePane('browser')}
                      onFocus={() => setActiveBlock('browser')}
                      onToggleMaximize={() =>
                        updateActiveTab({
                          maximizedBlock: isMax ? null : 'browser',
                        })
                      }
                      onClose={() =>
                        updateActiveTab({
                          showBrowser: false,
                          maximizedBlock: isMax ? null : activeTab.maximizedBlock,
                        })
                      }
                    >
                      <BrowserPanel
                        url={activeTab.browserUrl}
                        onUrlChange={(url) => updateActiveTab({ browserUrl: url })}
                      />
                    </BlockFrame>
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('browser', e, 1)} />
                  )}
                </div>
              );
            }

            if (paneType === 'processes') {
              return null;
            }

            if (paneType === 'scripts' && activeTab.scriptsTermId && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'scripts')) {
              const isMax = activeTab.maximizedBlock === 'scripts';
              const isLeft = paneOrder.indexOf('scripts') < paneOrder.indexOf('terminal');
              return (
                <div
                  key="scripts-group"
                  style={{
                    display: 'flex',
                    height: '100%',
                    flexShrink: isMax ? 1 : 0,
                    flex: isMax ? 1 : undefined,
                    width: isMax ? '100%' : undefined,
                  }}
                >
                  {!isMax && !isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('scripts', e, -1)} />
                  )}
                  <div
                    style={{
                      width: isMax ? '100%' : scriptsWidth,
                      flex: isMax ? 1 : undefined,
                      flexShrink: isMax ? 1 : 0,
                      height: '100%',
                    }}
                  >
                    <BlockFrame
                      title="Scripts"
                      icon={<Play size={13} color="var(--accent)" />}
                      active={activeBlock === 'scripts'}
                      maximized={isMax}
                      draggableHeader
                      onHeaderDragStart={() => {
                        dragPaneRef.current = 'scripts';
                      }}
                      onHeaderDrop={() => movePane('scripts')}
                      onFocus={() => setActiveBlock('scripts')}
                      onToggleMaximize={() =>
                        updateActiveTab({
                          maximizedBlock: isMax ? null : 'scripts',
                        })
                      }
                      onClose={() =>
                        updateActiveTab({
                          scriptsTermId: null,
                          maximizedBlock: isMax ? null : activeTab.maximizedBlock,
                        })
                      }
                    >
                      <ScriptsPanel token={token} termId={activeTab.scriptsTermId} />
                    </BlockFrame>
                  </div>
                  {!isMax && isLeft && (
                    <div style={resizerStyle} onMouseDown={(e) => startResize('scripts', e, 1)} />
                  )}
                </div>
              );
            }

            if (paneType === 'system' && activeTab.showSystem && (!activeTab.maximizedBlock || activeTab.maximizedBlock === 'system')) {
              return (
                <div
                  key="system-group"
                  style={{
                    width: activeTab.maximizedBlock === 'system' ? '100%' : 240,
                    flexShrink: 0,
                    height: '100%',
                  }}
                >
                  <BlockFrame
                    title="System"
                    icon={<Activity size={13} color="var(--accent)" />}
                    active={activeBlock === 'system'}
                    maximized={activeTab.maximizedBlock === 'system'}
                    draggableHeader
                    onHeaderDragStart={() => {
                      dragPaneRef.current = 'system';
                    }}
                    onHeaderDrop={() => movePane('system')}
                    onFocus={() => setActiveBlock('system')}
                    onToggleMaximize={() =>
                      updateActiveTab({
                        maximizedBlock: activeTab.maximizedBlock === 'system' ? null : 'system',
                      })
                    }
                    onClose={() =>
                      updateActiveTab({
                        showSystem: false,
                        maximizedBlock: activeTab.maximizedBlock === 'system' ? null : activeTab.maximizedBlock,
                      })
                    }
                  >
                    <SystemWidget token={token} />
                  </BlockFrame>
                </div>
              );
            }

            return null;
          });
                })()}
              </div>
            );
          })}
        </main>

        <WidgetBar
          showFiles={activeTab.fileExplorers.length > 0}
          showContext={activeTab.showContext}
          showRules={activeTab.showRules}
          showBrowser={activeTab.showBrowser}
          showProcesses={activeTab.showProcesses}
          showNetwork={activeTab.showNetwork}
          showSystem={activeTab.showSystem}
          onToggleFiles={toggleFiles}
          onToggleContext={() => updateActiveTab({ showContext: !activeTab.showContext })}
          onToggleRules={() => updateActiveTab({ showRules: !activeTab.showRules })}
          onToggleBrowser={() => updateActiveTab({ showBrowser: !activeTab.showBrowser })}
          onToggleProcesses={() => updateActiveTab({ showProcesses: !activeTab.showProcesses })}
          onToggleNetwork={() => updateActiveTab({ showNetwork: !activeTab.showNetwork })}
          onToggleSystem={() => updateActiveTab({ showSystem: !activeTab.showSystem })}
          onOpenSsh={() => setShowSshModal(true)}
          onOpenDocker={() => setShowDockerModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onAddTerminal={() => {
            updateActiveTab({ maximizedBlock: null });
            setActiveBlock('terminal');
          }}
        />
      </div>

      <SshModal
        open={showSshModal}
        token={token}
        onClose={() => setShowSshModal(false)}
        onConnected={(session) => updateActiveTab({ sshSession: session, preview: null })}
      />

      <DockerModal
        open={showDockerModal}
        token={token}
        onClose={() => setShowDockerModal(false)}
        onAttach={(container) => {
          updateActiveTab({ sshSession: null, preview: null });
          setDockerSession(container);
        }}
      />

      <CommandPalette
        open={showPalette}
        onClose={() => setShowPalette(false)}
        actions={[
          { id: 'new-tab', label: 'New Terminal Tab', hint: 'Tab', run: handleNewTab },
          {
            id: 'toggle-files',
            label: 'Toggle File Explorer',
            hint: 'Panel',
            run: toggleFiles,
          },
          { id: 'toggle-context', label: 'Toggle AI Context', hint: 'Panel', run: () => updateActiveTab({ showContext: !activeTab.showContext }) },
          { id: 'toggle-rules', label: 'Toggle Global AI Rules', hint: 'Panel', run: () => updateActiveTab({ showRules: !activeTab.showRules }) },
          { id: 'toggle-browser', label: 'Toggle Web Browser', hint: 'Panel', run: () => updateActiveTab({ showBrowser: !activeTab.showBrowser }) },
          { id: 'toggle-processes', label: 'Open Processes', hint: 'Modal', run: () => updateActiveTab({ showProcesses: !activeTab.showProcesses }) },
          { id: 'open-ssh', label: 'SSH Quick Connect', hint: 'Modal', run: () => setShowSshModal(true) },
          { id: 'open-docker', label: 'Docker Quick-Attach', hint: 'Modal', run: () => setShowDockerModal(true) },
          ...tabs.map((t) => ({
            id: `tab-${t.id}`,
            label: `Switch to ${t.title}`,
            hint: 'Tab',
            run: () => setActiveTabId(t.id),
          })),
        ]}
      />

      <footer
        style={{
          height: 26,
          background: 'var(--bg-panel)',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 12px',
          fontSize: 11,
          color: 'var(--text-muted)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {[
            { label: '.zshrc', path: '~/.zshrc' },
            { label: '.bashrc', path: '~/.bashrc' },
            { label: '.npmrc', path: '~/.npmrc' },
          ].map((item) => (
            <button
              key={item.path}
              onClick={() => handleSelectFile(item.path)}
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                fontSize: 10.5,
                cursor: 'pointer',
                padding: '1px 7px',
                borderRadius: 4,
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--bg-elevated)')}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span>ShellDeck</span>
        <button
          onClick={() => setShowWorkspaceModal(true)}
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--accent)',
            fontSize: 10.5,
            fontWeight: 600,
            cursor: 'pointer',
            padding: '1px 8px',
            borderRadius: 4,
          }}
        >
          Workspace: {workspaces.find((w) => w.id === activeWorkspaceId)?.name || 'home'}
        </button>
      </footer>

      <SettingsModal
        open={showSettingsModal}
        token={token}
        prefs={prefs}
        onChangePrefs={setPrefs}
        onClose={() => setShowSettingsModal(false)}
        onImported={() => window.location.reload()}
      />

      <WorkspaceModal
        open={showWorkspaceModal}
        workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, hasPassword: Boolean(w.password) }))}
        activeId={activeWorkspaceId}
        onClose={() => setShowWorkspaceModal(false)}
        onCreate={(name, password) => {
          const id = `ws-${Date.now()}`;
          const freshState = {
            tabs: [
              {
                id: 'tab-1',
                title: 'Tab 1',
                sshSession: null,
                termTree: { type: 'leaf', id: `term-${Date.now()}` },
                fileExplorers: [{ id: `files-${Date.now()}` }],
                gitPanes: [],
                showContext: false,
                showRules: false,
                showBrowser: false,
                showProcesses: false,
                showNetwork: false,
                scriptsTermId: null,
                showSystem: false,
                preview: null,
                maximizedBlock: null,
              },
            ],
            activeTabId: 'tab-1',
          };
          setWorkspaces((prev) => [...prev, { id, name, password, state: freshState }]);
          setActiveWorkspaceId(id);
          setTabs(freshState.tabs as TabState[]);
          setActiveTabId('tab-1');
        }}
        onSelect={(id, passwordAttempt) => {
          const target = workspaces.find((w) => w.id === id);
          if (!target) return false;
          if (target.password && target.password !== passwordAttempt) return false;
          setActiveWorkspaceId(id);
          const st = target.state as { tabs?: TabState[]; activeTabId?: string };
          if (Array.isArray(st?.tabs) && st.tabs.length > 0) {
            setTabs(st.tabs);
            if (st.activeTabId) setActiveTabId(st.activeTabId);
          }
          return true;
        }}
        onUpdatePassword={(id, oldPass, newPass) => {
          const target = workspaces.find((w) => w.id === id);
          if (!target) return false;
          if (target.password && target.password !== oldPass) return false;
          setWorkspaces((prev) =>
            prev.map((w) => (w.id === id ? { ...w, password: newPass.trim() || undefined } : w))
          );
          return true;
        }}
        onRename={(id, newName) => {
          const trimmed = newName.trim();
          if (!trimmed) return false;
          if (!workspaces.some((w) => w.id === id)) return false;
          setWorkspaces((prev) =>
            prev.map((w) => (w.id === id ? { ...w, name: trimmed } : w))
          );
          return true;
        }}
        onDelete={(id, passwordAttempt) => {
          if (workspaces.length <= 1) return false;
          const target = workspaces.find((w) => w.id === id);
          if (!target) return false;
          if (target.password && target.password !== passwordAttempt) return false;
          const next = workspaces.filter((w) => w.id !== id);
          setWorkspaces(next);
          if (activeWorkspaceId === id) {
            const fallback = next[0];
            setActiveWorkspaceId(fallback.id);
            const st = fallback.state as { tabs?: TabState[]; activeTabId?: string };
            if (Array.isArray(st?.tabs) && st.tabs.length > 0) {
              setTabs(st.tabs);
              if (st.activeTabId) setActiveTabId(st.activeTabId);
            }
          }
          return true;
        }}
      />

      {confirmDuplicateGit && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 130,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 340,
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600 }}>Git Tab Already Open</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              A Git tab for <strong style={{ color: 'var(--text-primary)' }}>{confirmDuplicateGit.folderName}</strong> is already open. Do you want to open it again?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setConfirmDuplicateGit(null)}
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
                onClick={() => {
                  updateActiveTab({
                    gitPanes: [
                      ...activeTab.gitPanes,
                      { id: `git-${Date.now()}`, termId: confirmDuplicateGit.termId, folderName: confirmDuplicateGit.folderName },
                    ],
                    maximizedBlock: null,
                  });
                  setActiveBlock('git');
                  setConfirmDuplicateGit(null);
                }}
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
                Open Again
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab.showSystem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            style={{
              width: 680,
              height: 440,
              minWidth: 420,
              minHeight: 320,
              maxWidth: '95vw',
              maxHeight: '90vh',
              resize: 'both',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
            }}
          >
            <BlockFrame
              title={activeTab.sshSession ? `System (${activeTab.sshSession.label})` : 'System (local)'}
              icon={<Activity size={13} color="var(--accent)" />}
              active
              onClose={() => updateActiveTab({ showSystem: false })}
            >
              <SystemWidget token={token} sshId={activeTab.sshSession?.id || null} />
            </BlockFrame>
          </div>
        </div>
      )}

      {activeTab.showNetwork && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            style={{
              width: '92vw',
              maxWidth: 1100,
              height: 'calc(100vh - 36px)',
              minWidth: 'min(520px, 100%)',
              minHeight: 'min(340px, 100%)',
              resize: 'both',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
            }}
          >
            <BlockFrame
              title="Network & Open Ports"
              icon={<Wifi size={13} color="var(--accent-blue)" />}
              active
              onClose={() => updateActiveTab({ showNetwork: false })}
            >
              <NetworkPanel token={token} sshId={activeTab.sshSession?.id || null} />
            </BlockFrame>
          </div>
        </div>
      )}

      {activeTab.showProcesses && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            style={{
              width: '92vw',
              maxWidth: 1200,
              height: 'calc(100vh - 36px)',
              minWidth: 520,
              minHeight: 340,
              maxHeight: 'calc(100vh - 36px)',
              resize: 'both',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
            }}
          >
            <BlockFrame
              title="Processes"
              icon={<Cpu size={13} color="var(--accent)" />}
              active
              onClose={() => updateActiveTab({ showProcesses: false })}
            >
              <ProcessesPanel token={token} sshId={activeTab.sshSession?.id || null} />
            </BlockFrame>
          </div>
        </div>
      )}

      {activeTab.preview && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(5, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            style={{
              width: '96vw',
              height: '94vh',
              minWidth: 360,
              minHeight: 300,
              maxWidth: '98vw',
              maxHeight: '97vh',
              resize: 'both',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
            }}
          >
            <BlockFrame
              title={activeTab.preview.path}
              icon={<FileText size={13} color="var(--accent-blue)" />}
              active
              onClose={() => updateActiveTab({ preview: null })}
            >
              <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', overflow: 'hidden' }}>
                {(() => {
                  const openList = activeTab.openPreviews?.length ? activeTab.openPreviews : [activeTab.preview];
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'stretch',
                        gap: 4,
                        padding: '6px 10px 0 10px',
                        background: 'var(--bg-panel)',
                        borderBottom: '1px solid var(--border)',
                        overflowX: 'auto',
                        flexShrink: 0,
                      }}
                    >
                      {openList.map((file) => {
                        const isActive = file.path === activeTab.preview?.path;
                        return (
                          <div
                            key={file.path}
                            onClick={() => updateActiveTab({ preview: file })}
                            title={file.path}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '6px 12px',
                              fontSize: 12,
                              fontWeight: isActive ? 600 : 400,
                              borderRadius: '7px 7px 0 0',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              background: isActive ? 'var(--bg-root)' : 'transparent',
                              color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                              border: isActive ? '1px solid var(--border)' : '1px solid transparent',
                              borderTop: isActive ? '2px solid var(--accent)' : '2px solid transparent',
                              borderBottom: isActive ? '1px solid var(--bg-root)' : 'none',
                              marginBottom: isActive ? -1 : 0,
                              transition: 'background 0.12s ease, color 0.12s ease',
                            }}
                          >
                            <FileText size={12} color={isActive ? 'var(--accent-blue)' : 'var(--text-muted)'} />
                            <span>{file.name}</span>
                            <button
                              type="button"
                              aria-label={`Close ${file.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const nextOpen = openList.filter((p) => p.path !== file.path);
                                const nextActive =
                                  activeTab.preview?.path === file.path
                                    ? nextOpen[nextOpen.length - 1] || null
                                    : activeTab.preview;
                                updateActiveTab({ openPreviews: nextOpen, preview: nextActive });
                              }}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'inherit',
                                opacity: isActive ? 0.85 : 0.55,
                                cursor: 'pointer',
                                fontSize: 14,
                                lineHeight: 1,
                                padding: '0 2px',
                                borderRadius: 4,
                              }}
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <FilePreview
                    preview={activeTab.preview}
                    token={token}
                    sshId={activeTab.sshSession?.id || null}
                    onClose={() => updateActiveTab({ preview: null })}
                    onOpenFile={(filePath) => {
                      void openFilePreview(filePath).catch(() => {});
                    }}
                    onUpdated={(next) =>
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.id === activeTab.id
                            ? {
                                ...t,
                                preview: next,
                                openPreviews: (t.openPreviews || []).map((p) =>
                                  p.path === next.path ? next : p
                                ),
                              }
                            : t
                        )
                      )
                    }
                  />
                </div>
              </div>
            </BlockFrame>
          </div>
        </div>
      )}
    </div>
  );
}
