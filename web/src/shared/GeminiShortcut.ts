'use client';

import { useEffect } from 'react';

declare global {
  interface Window {
    shellDeckDesktop?: { openGemini: () => void };
  }
}

/** Registers the browser Command+G Gemini toggle shortcut and renders no UI. */
export function GeminiShortcut(): null {
  useEffect(() => {
    if (window.shellDeckDesktop) return;
    let geminiTab: Window | null = null;
    function onKeyDown(event: KeyboardEvent) {
      if (!event.metaKey || event.shiftKey || event.altKey || event.ctrlKey || event.code !== 'KeyG') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (geminiTab && !geminiTab.closed) {
        geminiTab.close();
        geminiTab = null;
      } else {
        geminiTab = window.open('https://gemini.google.com/', 'shelldeck-gemini', 'noopener,noreferrer');
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return null;
}
