'use client';

import { useEffect } from 'react';

declare global {
  interface Window {
    shellDeckDesktop?: { openGemini: () => void };
  }
}

/** Registers the browser Gemini shortcut and renders no UI. */
export function GeminiShortcut(): null {
  useEffect(() => {
    if (window.shellDeckDesktop) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!event.metaKey || !event.shiftKey || event.altKey || event.ctrlKey || event.code !== 'KeyG') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) window.open('https://gemini.google.com/', '_blank', 'noopener,noreferrer');
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return null;
}
