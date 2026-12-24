'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { FileLocation } from './FilePreview';
import styles from './FilePreviewDialog.module.css';

export interface ContentMatch extends FileLocation {
  text: string;
}

interface SearchScope {
  root: string;
  token: string;
  sshId?: string;
}

/** Searches the selected workspace for literal text or declarations. */
export async function findContent(
  { root, token, sshId }: SearchScope, query: string, signal: AbortSignal, definitions = false,
): Promise<{ matches: ContentMatch[]; limited: boolean }> {
  const params = new URLSearchParams({ path: root, token, q: query, definitions: String(definitions) });
  if (sshId) params.set('sshId', sshId);
  const response = await fetch(`/api/files/content-search?${params}`, { signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Search failed.');
  return data;
}

const LAST_SEARCH_KEY = 'shelldeck:lastContentSearch';

function readLastSearch(): string {
  try {
    return window.localStorage.getItem(LAST_SEARCH_KEY) || '';
  } catch {
    return '';
  }
}

function saveLastSearch(value: string) {
  try {
    window.localStorage.setItem(LAST_SEARCH_KEY, value);
  } catch {}
}

/** Displays workspace search results and opens the selected line. */
export function ContentSearch({
  scope, definitions, initialQuery, searchTrigger, onOpen, onClose,
}: {
  scope: SearchScope;
  definitions?: { word: string; matches: ContentMatch[]; limited: boolean };
  initialQuery?: string;
  searchTrigger?: number;
  onOpen: (match: ContentMatch) => void;
  onClose?: () => void;
}) {
  const { root, token, sshId } = scope;
  const [query, setQuery] = useState(() => initialQuery?.trim() || readLastSearch());
  const [result, setResult] = useState<{ matches: ContentMatch[]; limited: boolean }>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const needle = query.trim();

  useEffect(() => {
    if (searchTrigger === undefined || definitions) return;
    const next = initialQuery?.trim();
    if (next) {
      setResult(undefined);
      setError('');
      setQuery(next);
      saveLastSearch(next);
    }
    input.current?.focus();
    input.current?.select();
  }, [initialQuery, searchTrigger, definitions]);

  useEffect(() => {
    if (!definitions) {
      input.current?.focus();
      input.current?.select();
    }
  }, [definitions]);

  useEffect(() => {
    if (!needle || definitions) return;
    saveLastSearch(needle);
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const next = await findContent({ root, token, sshId }, needle, request.signal);
        if (!request.signal.aborted) setResult(next);
      } catch (err) {
        if (!request.signal.aborted) setError((err as Error).message);
      }
    }, 225);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [root, token, sshId, needle, definitions]);

  const visible = definitions ?? result;
  return (
    <section className={styles.search} aria-label={definitions ? 'Definitions' : 'Search files'}>
      <div className={styles.searchHeader}>
        <strong>{definitions ? `Definitions of ${definitions.word}` : 'Search'}</strong>
        {onClose && (
          <button type="button" className={styles.closeFile} onClick={onClose} aria-label="Close search" title="Close search (Esc)">
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {!definitions && (
        <input ref={input} value={query} aria-label="Search file contents" placeholder="Search file contents"
          maxLength={256}
          onChange={(event) => {
            if (event.target.value.trim() !== needle) {
              setResult(undefined);
              setError('');
            }
            setQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && result?.matches[0]) onOpen(result.matches[0]);
          }}
        />
      )}
      <div className={styles.searchScope} title={root}>{root}</div>
      <div role="status" className={styles.searchScope}>
        {error || (visible
          ? (visible.matches.length ? `${visible.matches.length} matching lines` : 'No matches') +
            (visible.limited ? ' · Search limit reached' : '')
          : needle ? 'Searching…' : '')}
      </div>
      <div className={styles.searchResults}>
        {visible?.matches.map((match) => {
          const cleanRoot = root.replace(/\/+$/, '');
          const rootName = cleanRoot.split('/').pop();
          const relative = match.path.startsWith(cleanRoot + '/')
            ? match.path.slice(cleanRoot.length + 1)
            : match.path;
          const displayPath = match.path.startsWith(cleanRoot + '/') && rootName
            ? `${rootName}/${relative}`
            : relative;
          return (
            <button type="button" key={`${match.path}:${match.line}`} onClick={() => onOpen(match)}>
              <span>{displayPath}:{match.line}</span>
              <code>{match.text}</code>
            </button>
          );
        })}
      </div>
    </section>
  );
}
