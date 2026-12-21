import { EXPLORER_HIDDEN_KEY, EXPLORER_SORT_KEY, normalizeExplorerSort } from '@/features/files/explorerPreferences';

export interface WorkspaceIndex {
  activeId: string;
  list: Array<{ id: string; name: string; password?: string; state: unknown }>;
}

export interface Snapshot {
  version: 1;
  workspaces: WorkspaceIndex;
  prefs: unknown;
  showHidden: boolean;
  fileSort?: string;
}

export interface Connection {
  connected: boolean;
  database?: string;
}

export async function mongoRequest<T>(token: string, path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/state/mongodb/${path}`, {
    ...options,
    headers: { 'X-ShellDeck-Token': token, 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || 'The MongoDB request failed.');
  }
  return response.json();
}

function readSnapshot(): Snapshot {
  return {
    version: 1,
    workspaces: JSON.parse(localStorage.getItem('shelldeck:workspaces') ?? 'null'),
    prefs: JSON.parse(localStorage.getItem('shelldeck:prefs') ?? 'null'),
    showHidden: localStorage.getItem(EXPLORER_HIDDEN_KEY) === 'true',
    fileSort: normalizeExplorerSort(localStorage.getItem(EXPLORER_SORT_KEY)),
  };
}

/** Saves the current local snapshot to the server's connected MongoDB database. */
export async function saveMongoWorkspace(token: string) {
  await mongoRequest(token, 'snapshot', { method: 'PUT', body: JSON.stringify({ snapshot: readSnapshot() }) });
}
