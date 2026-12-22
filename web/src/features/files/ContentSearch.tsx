'use client';

import { useEffect, useRef, useState } from 'react';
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

/** Displays workspace search results and opens the selected line. */
export function ContentSearch({
  scope, definitions, onOpen,
}: {
  scope: SearchScope;
  definitions?: { word: string; matches: ContentMatch[]; limited: boolean };
  onOpen: (match: ContentMatch) => void;
}) {
  const { root, token, sshId } = scope;
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ matches: ContentMatch[]; limited: boolean }>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const needle = query.trim();

  useEffect(() => {
    if (!definitions) input.current?.focus();
  }, [definitions]);

  useEffect(() => {
    if (!needle || definitions) return;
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
      {definitions ? <strong>Definitions of {definitions.word}</strong> : (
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
        {visible?.matches.map((match) => (
          <button type="button" key={`${match.path}:${match.line}`} onClick={() => onOpen(match)}>
            <span>{match.path.startsWith(root.replace(/\/$/, '') + '/') ? match.path.slice(root.replace(/\/$/, '').length + 1) : match.path}:{match.line}</span>
            <code>{match.text}</code>
          </button>
        ))}
      </div>
    </section>
  );
}
