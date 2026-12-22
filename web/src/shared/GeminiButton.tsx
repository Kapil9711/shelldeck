'use client';

import { useEffect } from 'react';
import { Sparkles } from 'lucide-react';

declare global {
  interface Window {
    shellDeckDesktop?: { openGemini: () => void };
  }
}

function openGemini() {
  if (window.shellDeckDesktop) window.shellDeckDesktop.openGemini();
  else window.open('https://gemini.google.com/', '_blank', 'noopener,noreferrer');
}

/** Opens Gemini from the workspace footer or browser shortcut. */
export function GeminiButton() {
  useEffect(() => {
    if (window.shellDeckDesktop) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!event.metaKey || !event.shiftKey || event.altKey || event.ctrlKey || event.code !== 'KeyG') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) openGemini();
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return (
    <footer style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border)', background: 'var(--bg-panel)' }}>
      <button type="button" onClick={openGemini} title="Open Gemini (⌘⇧G)" style={{
        display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px',
        background: 'transparent', border: 0, color: 'var(--text-primary)', cursor: 'pointer',
      }}>
        <Sparkles size={14} aria-hidden="true" /> Gemini
      </button>
    </footer>
  );
}
