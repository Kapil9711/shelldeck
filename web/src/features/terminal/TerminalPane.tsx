'use client';

import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';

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
    const query = new URLSearchParams({ token, termId });
    if (sshId) query.set('sshId', sshId);
    if (dockerId) query.set('dockerId', dockerId);
    if (initialCwd) query.set('cwd', initialCwd);
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/terminal?${query.toString()}`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'data') term.write(msg.data);
      } catch {
        // Ignore
      }
    };

    const onData = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data }));
      }
    });

    const onResize = () => {
      fitAddon.fit();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      }
    };
    const onSendText = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (text && ws.readyState === WebSocket.OPEN) {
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
    const observer = new ResizeObserver(() => onResize());
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      window.removeEventListener(`shelldeck:export-log-${termId}`, onExportLog);
      window.removeEventListener(`shelldeck:send-to-terminal-${termId}`, onSendText);
      window.removeEventListener('shelldeck:send-to-terminal', onSendText);
      window.removeEventListener('resize', onResize);
      onData.dispose();
      ws.close();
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
