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
  - Sort either explorer by name or modification time. Choose **Newest first** to put recently changed items at the top. Sort and hidden-file preferences are shared across explorers, remembered between launches, and included in workspace backups.
  - Right-click a file or folder to copy its quoted name, its absolute path, or its path relative to the explorer root, or to rename it.
  - Press **Cmd+P** (**Ctrl+P** on Windows/Linux) to find a file in the selected explorer, or the first visible explorer when none is selected. Results show file types and relative folders. Use the arrow keys and **Enter** to open the selected result. Search respects the hidden-files toggle and skips dependency and internal folders such as `node_modules` and `.git`.
  - Right-click a search result to copy its absolute path without opening the file.
  - Click any file to edit in **Monaco Editor** (`shelldeck-dark` theme) with syntax highlighting and **Save** confirmation, or preview Markdown, HTML, Images, and PDFs.
- **Git Panel**: View staged/working tree changes, VS Code–style diff modal, commit history checkout, local branch switch/rename/delete, and `.git/config` / `~/.gitconfig` shortcuts.
- **SSH Quick Connect & Saved Profiles**: Connect with `.pem` keys or passwords, save profiles to `~/.shelldeck/profiles.json`, and browse/edit/run remote processes & ports over SSH.
- **Docker Quick-Attach**: List running Docker containers and attach a shell in 1 click.
- **Shared AI Context & Global Rules**: Share `~/.shelldeck/context.md` (`$SHELLDECK_CONTEXT_FILE`) and edit global rules (`~/.gemini/GEMINI.md` / `~/.codex/AGENTS.md`) locally or over SSH, plus compress & save terminal logs.
- **Processes & Network**: Inspect running processes (threads, listening ports, command, environment) and scan local Wi-Fi/LAN devices.
- **Command Palette (`Cmd + K`)**: Fast keyboard switcher for tabs, panels, SSH, and Docker.
- **MongoDB workspace backup**: In **Settings**, enter a MongoDB connection string and select **Connect**. Once the Connected badge appears, **Save state** replaces the snapshot in the selected database. **Load state** opens a ShellDeck confirmation dialog before replacing the local workspace layout, appearance, and hidden-file preference.
  - The database icon in the top header saves the same snapshot without opening Settings.
  - ShellDeck uses the database in the connection string, or `shelldeck` if the string omits it. The database user needs read and write access to `shelldeck_state`.
  - The connection string stays in memory until ShellDeck restarts. Backups exclude workspace passwords, SSH sessions, and file previews. Loading preserves the passwords of matching local workspaces.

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

To include MongoDB integration tests, set `SHELLDECK_TEST_MONGOD` to a local
`mongod` executable. The test starts a temporary database on loopback.

The Settings panel uses the authenticated `GET` and `POST` routes at
`/api/state/mongodb/connection` to check and establish a connection. It uses
`GET` and `PUT` at `/api/state/mongodb/snapshot` to load and save state.

The file explorer uses the authenticated `GET /api/files/search` route with
`path`, `q`, and optional `hidden` or `sshId` query parameters. The authenticated
`POST /api/files/rename` route accepts JSON with `path`, `name`, and an optional
`sshId`. The new name must be a single file or folder name in the same directory.
