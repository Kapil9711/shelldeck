# ShellDeck

A sleek, Wave-inspired terminal workspace powered by **Node.js** (`node-pty`, `ws`, `ssh2`) and a **static Next.js** UI (`xterm.js`).

## Features
- **Local Terminal**: Full PTY shell (`zsh`/`bash`) via `node-pty` and `xterm.js`.
- **File Explorer & Previewer**: Single-click directory navigation and instant preview for code, Markdown, JSON, and images.
- **SSH Quick Connect (`.pem` & Password)**: Connect to remote servers or Docker containers with `.pem` private keys or passwords, plus remote SFTP file browsing.
- **Localhost Security**: Binds strictly to `127.0.0.1` with a per-session random auth token.

## Quick Start

```bash
# Install dependencies & build static UI
npm install
npm run build:web

# Run ShellDeck
npm start
```

Or install globally / publish to npm:
```bash
npm link
shelldeck
```

## Project Structure

```text
shelldeck/
├── bin/shelldeck.js          # CLI entry point
├── server/
│   ├── config/env.js         # Host, port, and session token
│   ├── features/
│   │   ├── terminal/         # Local PTY manager
│   │   ├── files/            # Local & SFTP file listing/preview
│   │   └── ssh/              # SSH + .pem connection manager
│   └── index.js              # Express + WebSocket server
├── web/                      # Static Next.js UI (output: 'export')
│   └── src/
│       ├── app/              # Layout, page, Wave-inspired theme
│       ├── features/         # terminal, files, ssh UI components
│       └── shared/           # TopBar & shared UI
└── test/                     # Unit tests (node --test)
```
