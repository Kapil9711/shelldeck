'use client';

import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { ReactNode } from 'react';

interface BlockFrameProps {
  title: string;
  badge?: string;
  icon?: ReactNode;
  active?: boolean;
  maximized?: boolean;
  headerActions?: ReactNode;
  onFocus?: () => void;
  onMinimize?: () => void;
  onToggleMaximize?: () => void;
  onClose?: () => void;
  draggableHeader?: boolean;
  onHeaderDragStart?: () => void;
  onHeaderDrop?: () => void;
  children: ReactNode;
}

export function BlockFrame({
  title,
  badge,
  icon,
  active = false,
  maximized = false,
  headerActions,
  onFocus,
  onMinimize,
  onToggleMaximize,
  onClose,
  draggableHeader = false,
  onHeaderDragStart,
  onHeaderDrop,
  children,
}: BlockFrameProps) {
  return (
    <section
      onMouseDown={onFocus}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        background: 'var(--bg-panel)',
        border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        borderRadius: 8,
        overflow: 'hidden',
        transition: 'border-color 0.15s ease',
      }}
    >
      <div
        draggable={draggableHeader}
        onDragStart={onHeaderDragStart}
        onDragOver={(e) => {
          if (onHeaderDrop) e.preventDefault();
        }}
        onDrop={onHeaderDrop}
        style={{
          height: 32,
          padding: '0 8px',
          background: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          fontSize: 12,
          userSelect: 'none',
          cursor: draggableHeader ? 'grab' : 'default',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1, overflow: 'hidden' }}>
          {icon}
          <span
            style={{
              fontWeight: 500,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </span>
          {badge && (
            <span
              style={{
                fontSize: 10.5,
                padding: '1px 6px',
                borderRadius: 4,
                background: 'rgba(63, 185, 80, 0.14)',
                color: 'var(--accent)',
                flexShrink: 0,
              }}
            >
              {badge}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {headerActions}
          {onMinimize && (
            <button
              onClick={onMinimize}
              title="Minimize"
              aria-label="Minimize"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 3,
                display: 'flex',
              }}
            >
              <Minus size={12} />
            </button>
          )}
          {onToggleMaximize && (
            <button
              onClick={onToggleMaximize}
              title={maximized ? 'Restore' : 'Maximize'}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 3,
                display: 'flex',
              }}
            >
              {maximized ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              title="Close pane"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 3,
                display: 'flex',
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {children}
      </div>
    </section>
  );
}
