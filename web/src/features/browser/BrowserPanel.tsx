'use client';

import { useState } from 'react';
import { RotateCw } from 'lucide-react';

export function BrowserPanel() {
  const [inputUrl, setInputUrl] = useState('');
  const [activeUrl, setActiveUrl] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const handleGo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputUrl.trim();
    if (!trimmed) return;
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    setInputUrl(normalized);
    setActiveUrl(normalized);
    setReloadKey((k) => k + 1);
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
