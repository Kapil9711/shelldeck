'use client';

import {
  useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode,
} from 'react';
import { PREVIEW_DIVIDER_SIZE, previewSplitLimits } from './previewSplitSize.mjs';
import styles from './FilePreviewDialog.module.css';

const SPLIT_SIZE_KEY = 'shelldeck:previewSplitSize';

function readSplitSizes(): { width?: number; height?: number } {
  try {
    const raw = window.localStorage.getItem(SPLIT_SIZE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return {
      width: typeof parsed.width === 'number' && Number.isFinite(parsed.width) ? parsed.width : undefined,
      height: typeof parsed.height === 'number' && Number.isFinite(parsed.height) ? parsed.height : undefined,
    };
  } catch {
    return {};
  }
}

function saveSplitSizes(next: { width?: number; height?: number }) {
  try {
    window.localStorage.setItem(SPLIT_SIZE_KEY, JSON.stringify(next));
  } catch {}
}

/** Gives the preview explorer an independently resizable width or stacked height. */
export function PreviewSplit({
  explorer, hideExplorer = false, children,
}: {
  explorer: ReactNode;
  hideExplorer?: boolean;
  children: ReactNode;
}) {
  const splitRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<HTMLElement>(null);
  const drag = useRef<{ pointerId: number; start: number; size: number } | null>(null);
  const explorerId = useId();
  const [stacked, setStacked] = useState(false);
  const [sizes, setSizes] = useState<{ width?: number; height?: number }>(() => readSplitSizes());
  const [measurement, setMeasurement] = useState({ width: 0, height: 0, explorerWidth: 0, explorerHeight: 0 });

  useLayoutEffect(() => {
    const split = splitRef.current;
    const sidebar = explorerRef.current;
    if (!split || !sidebar) return;
    const media = window.matchMedia('(max-width: 600px)');
    const measure = () => {
      setStacked(media.matches);
      setMeasurement({
        width: split.clientWidth,
        height: split.clientHeight,
        explorerWidth: sidebar.offsetWidth,
        explorerHeight: sidebar.offsetHeight,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(split);
    observer.observe(sidebar);
    media.addEventListener('change', measure);
    measure();
    return () => {
      observer.disconnect();
      media.removeEventListener('change', measure);
    };
  }, []);

  const current = stacked ? measurement.explorerHeight : measurement.explorerWidth;
  const limits = previewSplitLimits(stacked ? measurement.height : measurement.width, stacked);
  const resize = (next: number) => {
    const value = Math.max(limits.min, Math.min(limits.max, next));
    setSizes((previous) => {
      const updated = { ...previous, [stacked ? 'height' : 'width']: value };
      saveSplitSizes(updated);
      return updated;
    });
  };
  const coordinate = (event: PointerEvent) => stacked ? event.clientY : event.clientX;

  function handleDividerKey(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 48 : 16;
    const before = stacked ? 'ArrowUp' : 'ArrowLeft';
    const after = stacked ? 'ArrowDown' : 'ArrowRight';
    if (event.key === before) resize(current - step);
    else if (event.key === after) resize(current + step);
    else if (event.key === 'Home') resize(limits.min);
    else if (event.key === 'End') resize(limits.max);
    else return;
    event.preventDefault();
  }

  const style = {
    '--preview-divider-size': `${PREVIEW_DIVIDER_SIZE}px`,
    '--preview-explorer-min': measurement.width > 0 ? `${limits.min}px` : undefined,
    '--preview-explorer-max': measurement.width > 0 ? `${limits.max}px` : undefined,
    '--preview-explorer-width': sizes.width === undefined ? undefined : `${sizes.width}px`,
    '--preview-explorer-height': sizes.height === undefined ? undefined : `${sizes.height}px`,
  } as CSSProperties;

  if (hideExplorer) {
    return (
      <div className={styles.split} style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <div className={styles.editor}>{children}</div>
      </div>
    );
  }

  return (
    <div ref={splitRef} className={styles.split} style={style}>
      <aside ref={explorerRef} id={explorerId} className={styles.explorer} aria-label="File explorer">
        {explorer}
      </aside>
      <div
        className={styles.divider}
        role="separator"
        tabIndex={0}
        title="Resize file explorer"
        aria-label="Resize file explorer"
        aria-controls={explorerId}
        aria-orientation={stacked ? 'horizontal' : 'vertical'}
        aria-valuemin={limits.min}
        aria-valuemax={limits.max}
        aria-valuenow={current}
        onKeyDown={handleDividerKey}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointerId: event.pointerId, start: coordinate(event), size: current };
        }}
        onPointerMove={(event) => {
          if (drag.current?.pointerId === event.pointerId) {
            resize(drag.current.size + coordinate(event) - drag.current.start);
          }
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      />
      <div className={styles.editor}>{children}</div>
    </div>
  );
}
