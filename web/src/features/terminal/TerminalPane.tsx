'use client';

import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { encodeShiftEnter } from './terminalKeys.mjs';

interface TerminalPaneProps {
  token: string;
  termId: string;
  sshId: string | null;
  dockerId?: string | null;
  initialCwd?: string;
}

export function TerminalPane({ token, termId, sshId, dockerId, initialCwd }: TerminalPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    if (!containerRef.current || !token) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
      theme: {
        background: '#0b0f14',
        foreground: '#e6edf3',
        cursor: '#3fb950',
        selectionBackground: 'rgba(88, 166, 255, 0.25)',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();
    termRef.current = term;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let disposed = false;
    let exited = false;
    let reconnectAttempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pongTimer: ReturnType<typeof setTimeout> | null = null;

    const buildWsUrl = (isReconnect: boolean) => {
      const query = new URLSearchParams({ token, termId });
      if (sshId) query.set('sshId', sshId);
      if (dockerId) query.set('dockerId', dockerId);
      if (initialCwd) query.set('cwd', initialCwd);
      if (isReconnect) query.set('reconnect', '1');
      return `${proto}//${window.location.host}/ws/terminal?${query.toString()}`;
    };

    const scheduleReconnect = () => {
      if (disposed || exited || reconnectTimer) return;
      const delay = Math.min(1000 * 2 ** reconnectAttempt, 10000);
      reconnectAttempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect(true);
      }, delay);
    };

    const connect = (isReconnect: boolean) => {
      if (disposed || exited) return;
      const current = wsRef.current;
      if (current && (current.readyState === WebSocket.OPEN || current.readyState === WebSocket.CONNECTING)) {
        return;
      }

      const ws = new WebSocket(buildWsUrl(isReconnect));
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempt = 0;
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'data') {
            term.write(msg.data);
          } else if (msg.type === 'pong') {
            if (pongTimer) {
              clearTimeout(pongTimer);
              pongTimer = null;
            }
          } else if (msg.type === 'exit') {
            exited = true;
          }
        } catch {
          // Ignore
        }
      };

      ws.onerror = () => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      };

      ws.onclose = () => {
        if (pongTimer) {
          clearTimeout(pongTimer);
          pongTimer = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        scheduleReconnect();
      };
    };

    connect(false);

    const ensureConnected = () => {
      if (disposed || exited) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        reconnectAttempt = 0;
        connect(true);
        return;
      }
      if (ws.readyState === WebSocket.OPEN && !pongTimer) {
        ws.send(JSON.stringify({ type: 'ping' }));
        pongTimer = setTimeout(() => {
          pongTimer = null;
          if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            ws.close();
          }
        }, 2000);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') ensureConnected();
    };

    const onData = term.onData((data) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data }));
      } else {
        ensureConnected();
      }
    });
    term.attachCustomKeyEventHandler((event) => {
      const key = encodeShiftEnter(event);
      if (key === undefined) return true;
      event.preventDefault();
      term.input(key, true);
      return false;
    });

    let wasHidden = false;
    const onResize = () => {
      const el = containerRef.current;
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) {
        wasHidden = true;
        return;
      }
      const buf = term.buffer.active;
      const wasAtBottom = buf.viewportY >= buf.baseY - 1;
      fitAddon.fit();
      if (wasHidden || wasAtBottom) {
        wasHidden = false;
        // Wait one frame so xterm updates its internal scroll height after fit().
        requestAnimationFrame(() => term.scrollToBottom());
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      }
    };
    const onSendText = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      const ws = wsRef.current;
      if (text && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data: text }));
        term.focus();
      }
    };
    const onExportLog = async () => {
      const buf = term.buffer.active;
      const lines: string[] = [];
      for (let i = 0; i < buf.length; i++) {
        const line = buf.getLine(i)?.translateToString(true);
        if (line !== undefined) lines.push(line);
      }
      await fetch(`/api/context/compress-log?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawLog: lines.join('\n'), source: `terminal-${termId}` }),
      });
    };
    window.addEventListener(`shelldeck:export-log-${termId}`, onExportLog);
    window.addEventListener(`shelldeck:send-to-terminal-${termId}`, onSendText);
    window.addEventListener('shelldeck:send-to-terminal', onSendText);
    window.addEventListener('resize', onResize);
    window.addEventListener('online', ensureConnected);
    window.addEventListener('focus', ensureConnected);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const observer = new ResizeObserver(() => onResize());
    observer.observe(containerRef.current);

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pongTimer) clearTimeout(pongTimer);
      observer.disconnect();
      window.removeEventListener(`shelldeck:export-log-${termId}`, onExportLog);
      window.removeEventListener(`shelldeck:send-to-terminal-${termId}`, onSendText);
      window.removeEventListener('shelldeck:send-to-terminal', onSendText);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('online', ensureConnected);
      window.removeEventListener('focus', ensureConnected);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      onData.dispose();
      wsRef.current?.close();
      wsRef.current = null;
      term.dispose();
    };
  }, [token, sshId]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const textPath = e.dataTransfer.getData('text/plain');
    if (textPath) {
      ws.send(JSON.stringify({ type: 'data', data: `"${textPath}" ` }));
      termRef.current?.focus();
      return;
    }
    if (e.dataTransfer.files?.length) {
      const paths = Array.from(e.dataTransfer.files)
        .map((f) => `"${(f as File & { path?: string }).path || f.name}"`)
        .join(' ');
      ws.send(JSON.stringify({ type: 'data', data: `${paths} ` }));
      termRef.current?.focus();
    }
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      style={{
        flex: 1,
        height: '100%',
        padding: '8px 10px 16px 10px',
        background: '#0b0f14',
        overflow: 'hidden',
        display: 'flex',
      }}
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%', overflow: 'hidden' }} />
    </div>
  );
}
