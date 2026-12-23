'use client';

import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';

export interface BrowserPanelProps {
  url?: string;
  onUrlChange?: (url: string) => void;
}

/**
 * Normalize a user-entered browser URL by adding https:// when no http(s) scheme is present.
 * Returns an empty string for blank input.
 */
export function normalizeBrowserUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Embedded browser panel with a URL bar and reload button.
 * Controlled optionally by `url` and `onUrlChange` so the active URL persists across reloads and restarts.
 */
export function BrowserPanel({ url = '', onUrlChange }: BrowserPanelProps) {
  const [inputUrl, setInputUrl] = useState(url);
  const [activeUrl, setActiveUrl] = useState(url);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setInputUrl(url);
    setActiveUrl(url);
  }, [url]);

  const handleGo = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeBrowserUrl(inputUrl);
    if (!normalized) return;
    setInputUrl(normalized);
    setActiveUrl(normalized);
    setReloadKey((k) => k + 1);
    onUrlChange?.(normalized);
  };

  const handleFrameLoad = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
    try {
      const frameWindow = e.currentTarget.contentWindow;
      if (!frameWindow) return;
      // WHY: Forward Ctrl+Tab / Ctrl+Q from same-origin iframes to the parent window.
      // Cross-origin iframes throw a SecurityError here due to the browser Same-Origin Policy.
      frameWindow.addEventListener(
        'keydown',
        (event: KeyboardEvent) => {
          if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          if (event.key !== 'Tab' && event.key.toLowerCase() !== 'q') return;
          event.preventDefault();
          event.stopPropagation();
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: event.key,
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            }),
          );
        },
        true,
      );
    } catch {
      // Cross-origin iframe; browser blocks access to contentWindow.
    }
  };

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--bg-root)' }}>
      <form
        onSubmit={handleGo}
        style={{
          padding: '6px 10px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-panel)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <input
          value={inputUrl}
          onChange={(e) => setInputUrl(e.target.value)}
          placeholder="Enter URL (e.g. http://localhost:3000)"
          style={{
            flex: 1,
            padding: '5px 8px',
            borderRadius: 5,
            border: '1px solid var(--border)',
            background: 'var(--bg-root)',
            color: 'var(--text-primary)',
            fontSize: 12,
          }}
        />
        <button
          type="submit"
          style={{
            padding: '5px 10px',
            borderRadius: 5,
            border: 'none',
            background: 'var(--accent-blue)',
            color: '#0b0f14',
            fontWeight: 600,
            fontSize: 11.5,
            cursor: 'pointer',
          }}
        >
          Go
        </button>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          title="Refresh"
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            borderRadius: 5,
            padding: '5px 6px',
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          <RotateCw size={12} />
        </button>
      </form>
      {activeUrl ? (
        <iframe
          key={reloadKey}
          src={activeUrl}
          title="Web Browser"
          onLoad={handleFrameLoad}
          style={{ flex: 1, width: '100%', height: '100%', border: 'none', background: '#ffffff' }}
        />
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-secondary)',
            fontSize: 13,
          }}
        >
          Enter a URL above to open it in the browser.
        </div>
      )}
    </div>
  );
}
