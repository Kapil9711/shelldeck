const STORAGE_KEY = 'shelldeck:ssh-reload';

/**
 * Reads live SSH session references for a workspace from browser-tab storage.
 * @param {() => Storage} getStorage Accessor for browser session storage.
 * @param {string} workspaceId Workspace being restored.
 * @returns {Map<string, {id: string, label: string}>} Sessions keyed by workspace tab ID.
 */
export function readSshReloadState(getStorage, workspaceId) {
  const sessions = new Map();
  try {
    const saved = JSON.parse(getStorage().getItem(STORAGE_KEY) || 'null');
    if (saved?.workspaceId !== workspaceId || !Array.isArray(saved.sessions)) return sessions;
    for (const entry of saved.sessions) {
      if (typeof entry?.tabId === 'string' && typeof entry.id === 'string' && entry.id &&
          typeof entry.label === 'string') {
        sessions.set(entry.tabId, { id: entry.id, label: entry.label });
      }
    }
  } catch {
    // Browser storage can be unavailable or corrupt.
  }
  return sessions;
}

/**
 * Saves the current workspace's live SSH references in browser-tab storage.
 * @param {Storage} storage Browser session storage.
 * @param {string} workspaceId Current workspace.
 * @param {{id: string, sshSession: {id: string, label: string} | null}[]} tabs Workspace tabs.
 * @returns {void}
 * @throws {DOMException} If browser storage rejects the write.
 */
export function saveSshReloadState(storage, workspaceId, tabs) {
  const sessions = tabs.flatMap(({ id: tabId, sshSession }) =>
    sshSession ? [{ tabId, id: sshSession.id, label: sshSession.label }] : []
  );
  if (sessions.length) storage.setItem(STORAGE_KEY, JSON.stringify({ workspaceId, sessions }));
  else storage.removeItem(STORAGE_KEY);
}
