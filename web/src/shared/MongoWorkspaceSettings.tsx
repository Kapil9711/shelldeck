'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Database, Download, Upload } from 'lucide-react';
import { restoreBrowserUrls } from '@/features/browser/restoreBrowserUrls.mjs';
import { EXPLORER_HIDDEN_KEY, EXPLORER_SORT_KEY, normalizeExplorerSort } from '@/features/files/explorerPreferences';
import { mongoRequest, saveMongoWorkspace, type Connection, type Snapshot, type WorkspaceIndex } from './mongoWorkspaceClient';
import styles from './MongoWorkspaceSettings.module.css';

function restoreSnapshot(snapshot: Snapshot) {
  let current: WorkspaceIndex | null = null;
  try {
    current = JSON.parse(localStorage.getItem('shelldeck:workspaces') ?? 'null');
  } catch {
    // A backup can still recover a damaged local workspace.
  }
  const list = snapshot.workspaces.list.map((workspace) => {
    const local = Array.isArray(current?.list)
      ? current.list.find((item) => item?.id === workspace.id && item.name === workspace.name)
      : undefined;
    return {
      ...workspace,
      password: local?.password,
      state: restoreBrowserUrls(workspace.state, local?.state),
    };
  });
  const updates = [
    ['shelldeck:workspaces', JSON.stringify({ activeId: snapshot.workspaces.activeId, list })],
    ['shelldeck:prefs', JSON.stringify(snapshot.prefs)],
    [EXPLORER_HIDDEN_KEY, String(snapshot.showHidden)],
  ];
  if (snapshot.fileSort !== undefined) updates.push([EXPLORER_SORT_KEY, normalizeExplorerSort(snapshot.fileSort)]);
  const previous = updates.map(([key]) => [key, localStorage.getItem(key)] as const);
  let applied = 0;
  try {
    for (const [key, value] of updates) {
      localStorage.setItem(key, value);
      applied++;
    }
  } catch (error) {
    for (const [key] of previous.slice(0, applied)) localStorage.removeItem(key);
    for (const [key, value] of previous.slice(0, applied)) {
      if (value !== null) localStorage.setItem(key, value);
    }
    throw error;
  }
}

/** Asks for confirmation before replacing local data with a fetched snapshot. */
function RestoreConfirmation({ onCancel, onConfirm, error }: {
  onCancel: () => void;
  onConfirm: () => void;
  error: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.confirmation}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
    >
      <h2 id={titleId}>Load saved state?</h2>
      <p id={descriptionId}>This will replace your local workspace layout and preferences with the state saved in MongoDB.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.confirmationActions}>
        <button type="button" onClick={onCancel} autoFocus>Cancel</button>
        <button type="button" onClick={onConfirm}>Load state</button>
      </div>
    </dialog>
  );
}

const MONGO_URI_STORAGE_KEY = 'shelldeck:mongoUri';

function readSavedMongoUri(): string {
  try {
    return window.localStorage.getItem(MONGO_URI_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveMongoUri(value: string) {
  try {
    const trimmed = value.trim();
    if (trimmed) window.localStorage.setItem(MONGO_URI_STORAGE_KEY, trimmed);
    else window.localStorage.removeItem(MONGO_URI_STORAGE_KEY);
  } catch {
    // Ignore storage quota or privacy mode errors.
  }
}

/** Lets the user connect to MongoDB and manually save or restore their workspace. */
export function MongoWorkspaceSettings({ token, onRestored }: { token: string; onRestored: () => void }) {
  const [uri, setUri] = useState(() => readSavedMongoUri());
  const [connection, setConnection] = useState<Connection>({ connected: false });
  const [operation, setOperation] = useState<'check' | 'connect' | 'save' | 'load' | null>('check');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pendingSnapshot, setPendingSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const savedUri = readSavedMongoUri();
    mongoRequest<Connection>(token, 'connection', { signal: controller.signal })
      .then(async (status) => {
        if (controller.signal.aborted) return;
        if (status.connected || !savedUri) {
          setConnection(status);
          return;
        }
        try {
          const connected = await mongoRequest<Connection>(token, 'connection', {
            method: 'POST',
            body: JSON.stringify({ uri: savedUri }),
            signal: controller.signal,
          });
          if (!controller.signal.aborted) setConnection(connected);
        } catch {
          if (!controller.signal.aborted) setConnection(status);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not check MongoDB connection.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setOperation(null);
      });
    return () => controller.abort();
  }, [token]);

  async function run(action: 'connect' | 'save' | 'load', task: () => Promise<void>) {
    setOperation(action);
    setError('');
    setMessage('');
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The MongoDB request failed.');
      if (action !== 'connect') {
        try { setConnection(await mongoRequest<Connection>(token, 'connection')); } catch { setConnection({ connected: false }); }
      }
    } finally {
      setOperation(null);
    }
  }

  function connect(event: FormEvent) {
    event.preventDefault();
    void run('connect', async () => {
      const trimmed = uri.trim();
      const result = await mongoRequest<Connection>(token, 'connection', { method: 'POST', body: JSON.stringify({ uri: trimmed }) });
      setConnection(result);
      saveMongoUri(trimmed);
      setUri(trimmed);
    });
  }

  function save() {
    void run('save', async () => {
      await saveMongoWorkspace(token);
      setMessage('Workspace state saved to MongoDB.');
    });
  }

  function load() {
    void run('load', async () => {
      const { snapshot } = await mongoRequest<{ snapshot: Snapshot }>(token, 'snapshot');
      setPendingSnapshot(snapshot);
    });
  }

  function confirmLoad() {
    if (!pendingSnapshot) return;
    try {
      restoreSnapshot(pendingSnapshot);
      onRestored();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore workspace state.');
    }
  }

  return (
    <section className={styles.section} aria-label="MongoDB workspace backup">
      <header className={styles.header}>
        <h2><Database size={15} /> MongoDB</h2>
        <span role="status" className={connection.connected ? styles.connected : styles.disconnected}>
          {connection.connected && <CheckCircle2 size={14} />}
          {operation === 'check' ? 'Checking…' : connection.connected ? 'Connected' : 'Disconnected'}
        </span>
      </header>
      <form className={styles.form} onSubmit={connect}>
        <label>
          Connection string
          <input type="password" autoComplete="off" spellCheck={false} placeholder="mongodb:// or mongodb+srv://" value={uri} onChange={(event) => setUri(event.target.value)} />
        </label>
        <button type="submit" disabled={!uri.trim() || operation !== null}>{operation === 'connect' ? 'Connecting…' : 'Connect'}</button>
      </form>
      {connection.database && connection.connected && <p className={styles.detail}>Database <strong>{connection.database}</strong></p>}
      <div className={styles.actions}>
        <button type="button" onClick={save} disabled={!connection.connected || operation !== null}><Upload size={14} />{operation === 'save' ? 'Saving…' : 'Save state'}</button>
        <button type="button" onClick={load} disabled={!connection.connected || operation !== null}><Download size={14} />{operation === 'load' ? 'Loading…' : 'Load state'}</button>
      </div>
      {error && !pendingSnapshot && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.detail} role="status">{message}</p>}
      {pendingSnapshot && (
        <RestoreConfirmation
          error={error}
          onCancel={() => { setPendingSnapshot(null); setError(''); }}
          onConfirm={confirmLoad}
        />
      )}
    </section>
  );
}
