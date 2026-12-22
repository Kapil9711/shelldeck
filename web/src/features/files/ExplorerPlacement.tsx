'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Moves the same explorer between its workspace pane and the preview dialog. */
export function ExplorerPlacement({ destination, children }: { destination: HTMLElement | null; children: ReactNode }) {
  const home = useRef<HTMLDivElement>(null);
  const workspaceFocus = useRef<HTMLElement | null>(null);
  const wasMoved = useRef(false);
  const [host, setHost] = useState<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const container = document.createElement('div');
    container.style.height = '100%';
    setHost(container);
  }, []);

  useLayoutEffect(() => {
    const target = destination ?? home.current;
    if (!host || !target) return;
    // WHY: Moving a stable portal host retains explorer state and its scrollable DOM.
    target.append(host);
    if (!destination && wasMoved.current && workspaceFocus.current?.isConnected) {
      workspaceFocus.current.focus({ preventScroll: true });
    }
    wasMoved.current = Boolean(destination);
    return () => host.remove();
  }, [destination, host]);

  return (
    <>
      <div ref={home} style={{ height: '100%' }} />
      {host && createPortal(
        <div
          style={{ height: '100%' }}
          onFocusCapture={(event) => {
            if (!destination && event.target instanceof HTMLElement) workspaceFocus.current = event.target;
          }}
        >
          {children}
        </div>,
        host,
      )}
    </>
  );
}
