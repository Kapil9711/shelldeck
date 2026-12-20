# ShellDeck

A sleek, Wave-inspired terminal workspace powered by **Node.js** (`node-pty`, `ws`, `ssh2`) and a **static Next.js** UI (`xterm.js`, Monaco Editor).

## Installation & Usage

### Run with `npx` (no install)
```bash
npx shelldeck
```

### Install globally
```bash
npm install -g shelldeck
shelldeck
```

Running `shelldeck` starts a local server on `127.0.0.1:4312` with a random session token and opens a standalone app window.

## Features
- **Split Terminals**: Recursive vertical/horizontal splits (`node-pty` + `xterm.js`) with scrollback replay and automatic `cwd` persistence.
- **File Explorer & Monaco Editor**:
  - Right-bar **Files** opens your home directory (`~`) with full navigation.
  - Terminal-opened **Files** opens a VS Code–style expandable tree rooted at that terminal's folder.
  - Click any file to edit in **Monaco Editor** (`shelldeck-dark` theme) with syntax highlighting and **Save** confirmation, or preview Markdown, HTML, Images, and PDFs.
- **Git Panel**: View staged/working tree changes, VS Code–style diff modal, commit history checkout, local branch switch/rename/delete, and `.git/config` / `~/.gitconfig` shortcuts.
- **SSH Quick Connect & Saved Profiles**: Connect with `.pem` keys or passwords, save profiles to `~/.shelldeck/profiles.json`, and browse/edit/run remote processes & ports over SSH.
- **Docker Quick-Attach**: List running Docker containers and attach a shell in 1 click.
- **Shared AI Context & Global Rules**: Share `~/.shelldeck/context.md` (`$SHELLDECK_CONTEXT_FILE`) and edit global rules (`~/.gemini/GEMINI.md` / `~/.codex/AGENTS.md`) locally or over SSH, plus compress & save terminal logs.
- **Processes & Network**: Inspect running processes (threads, listening ports, command, environment) and scan local Wi-Fi/LAN devices.
- **Command Palette (`Cmd + K`)**: Fast keyboard switcher for tabs, panels, SSH, and Docker.

## Environment Variables
- `PORT` — Server port (default: `4312`)
- `SHELLDECK_TOKEN` — Custom auth token (default: random 48-char hex per session)

## Local Development

```bash
# Install dependencies, build static UI, and link globally
npm run setup

# Rebuild UI and restart server
npm run dev

# Run unit tests
npm test
```
