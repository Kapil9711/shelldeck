'use strict';

const THEMES = ['wave', 'midnight', 'dracula', 'tokyonight', 'nord', 'monokai'];
const PANES = ['terminal', 'preview', 'files', 'git', 'context', 'rules', 'browser', 'processes', 'scripts', 'system'];

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function cleanTermTree(node, depth = 0) {
  if (isRecord(node) && depth <= 64) {
    if (node.type === 'leaf' && typeof node.id === 'string') return { type: 'leaf', id: node.id };
    if (node.type === 'split' && ['horizontal', 'vertical'].includes(node.direction) &&
        Array.isArray(node.children) && node.children.length === 2) {
      return { type: 'split', direction: node.direction, children: node.children.map((child) => cleanTermTree(child, depth + 1)) };
    }
  }
  throw new Error('The snapshot contains an invalid terminal layout.');
}

/** Returns an HTTP(S) browser URL, or undefined for missing or invalid snapshot data. */
function cleanBrowserUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return value;
  } catch {
    // Older or malformed snapshots can still restore the rest of the layout.
  }
  return undefined;
}

function cleanTab(tab) {
  if (!isRecord(tab) || typeof tab.id !== 'string' || typeof tab.title !== 'string') {
    throw new Error('The snapshot contains an invalid workspace tab.');
  }
  const fileExplorers = (Array.isArray(tab.fileExplorers) ? tab.fileExplorers : []).map((pane) => {
    if (!isRecord(pane) || typeof pane.id !== 'string') throw new Error('Invalid file explorer.');
    return { id: pane.id, initialPath: typeof pane.initialPath === 'string' ? pane.initialPath : undefined };
  });
  const gitPanes = (Array.isArray(tab.gitPanes) ? tab.gitPanes : []).map((pane) => {
    if (!isRecord(pane) || ![pane.id, pane.termId, pane.folderName].every((value) => typeof value === 'string')) {
      throw new Error('Invalid Git pane.');
    }
    return { id: pane.id, termId: pane.termId, folderName: pane.folderName };
  });
  const legacyTermId = Array.isArray(tab.terminalIds) ? tab.terminalIds[0] : undefined;
  const termTree = tab.termTree ?? { type: 'leaf', id: typeof legacyTermId === 'string' ? legacyTermId : 'term-1' };
  const browserUrl = cleanBrowserUrl(tab.browserUrl);
  return {
    id: tab.id, title: tab.title, termTree: cleanTermTree(termTree), fileExplorers, gitPanes,
    showContext: tab.showContext === true, showRules: tab.showRules === true,
    showBrowser: tab.showBrowser === true, showProcesses: tab.showProcesses === true,
    ...(browserUrl ? { browserUrl } : {}),
    showNetwork: tab.showNetwork === true, showSystem: tab.showSystem === true,
    scriptsTermId: typeof tab.scriptsTermId === 'string' ? tab.scriptsTermId : null,
    maximizedBlock: typeof tab.maximizedBlock === 'string' && tab.maximizedBlock !== 'preview' ? tab.maximizedBlock : null,
    sshSession: null, preview: null,
  };
}

function cleanWorkspace(workspace) {
  if (!isRecord(workspace) || typeof workspace.id !== 'string' || typeof workspace.name !== 'string' || !isRecord(workspace.state)) {
    throw new Error('The snapshot contains an invalid workspace.');
  }
  const state = workspace.state;
  const layout = {};
  if (Array.isArray(state.tabs)) {
    layout.tabs = state.tabs.map(cleanTab);
    layout.activeTabId = layout.tabs.some((tab) => tab.id === state.activeTabId) ? state.activeTabId : layout.tabs[0]?.id;
  }
  if (Array.isArray(state.paneOrder) && state.paneOrder.length) {
    const order = state.paneOrder.filter((pane) => PANES.includes(pane));
    if (order.length) layout.paneOrder = [...new Set(order)];
  }
  for (const field of ['filesWidth', 'previewWidth', 'gitWidth', 'contextWidth', 'browserWidth', 'systemWidth']) {
    if (Number.isFinite(state[field])) layout[field] = state[field];
  }
  return { id: workspace.id, name: workspace.name, state: layout };
}

/** Validates a cloud snapshot and returns only workspace layout and appearance data. */
function cleanWorkspaceSnapshot(snapshot) {
  if (!isRecord(snapshot) || snapshot.version !== 1 || !isRecord(snapshot.workspaces) ||
      !Array.isArray(snapshot.workspaces.list) || !snapshot.workspaces.list.length) {
    throw new Error('A valid ShellDeck workspace snapshot is required.');
  }
  const list = snapshot.workspaces.list.map(cleanWorkspace);
  const activeId = list.some((workspace) => workspace.id === snapshot.workspaces.activeId)
    ? snapshot.workspaces.activeId : list[0].id;
  const prefs = {};
  const appearance = snapshot.prefs;
  if (isRecord(appearance)) {
    if (typeof appearance.fontFamily === 'string') prefs.fontFamily = appearance.fontFamily;
    if (THEMES.includes(appearance.theme)) prefs.theme = appearance.theme;
    if (typeof appearance.accent === 'string' && /^#[\da-f]{6}$/i.test(appearance.accent)) prefs.accent = appearance.accent;
    if (['material', 'minimal'].includes(appearance.iconPack)) prefs.iconPack = appearance.iconPack;
  }
  const fileSort = ['name', 'name-desc', 'newest', 'oldest'].includes(snapshot.fileSort) ? snapshot.fileSort : undefined;
  return {
    version: 1, workspaces: { activeId, list }, prefs, showHidden: snapshot.showHidden === true,
    ...(fileSort ? { fileSort } : {}),
  };
}

module.exports = { cleanWorkspaceSnapshot };
