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
- **SSH Reload Recovery**: Reload the ShellDeck browser tab with `Cmd + R` to resume the same remote shell and working directory while the SSH connection is still active. If the connection has expired, use SSH Quick Connect again.
- **Multiline Terminal Input**: In Codex CLI, press `Shift + Enter` to insert a newline and `Enter` to submit. ShellDeck sends Shift+Enter as a distinct CSI-u key sequence.
- **Docker Quick-Attach**: List running Docker containers and attach a shell in 1 click.
- **Shared AI Context & Global Rules**: Share `~/.shelldeck/context.md` (`$SHELLDECK_CONTEXT_FILE`) and edit global rules (`~/.gemini/GEMINI.md` / `~/.codex/AGENTS.md`) locally or over SSH, plus compress & save terminal logs.
- **Processes & Network**: Inspect running processes (threads, listening ports, command, environment) and scan local Wi-Fi/LAN devices.
  - **Network & Open Ports** shows the port numbers of local TCP listeners and bound UDP sockets visible to ShellDeck.
  - Opening **Network & Open Ports** starts background LAN discovery for the life of the ShellDeck server. The LAN list includes names, IP addresses, MAC addresses and interfaces when available. Devices that advertise HTTP or HTTPS over Bonjour appear with copyable Browser links. **Scan ports** remains a manual per-device check for common ports.
- **Command Palette (`Cmd + K`)**: Fast keyboard switcher for tabs, panels, SSH, and Docker.
- **MongoDB workspace backup**: In **Settings**, enter a MongoDB connection string and select **Connect**. Once the Connected badge appears, **Save state** replaces the snapshot in the selected database. **Load state** opens a ShellDeck confirmation dialog before replacing the local workspace layout, appearance, and hidden-file preference.
  - The database icon in the top header saves the same snapshot without opening Settings.
  - The Browser pane remembers the last URL opened from its address bar for each workspace tab. **Save state** includes that URL in MongoDB, and **Load state** restores it. If an older backup is missing a URL, ShellDeck keeps the URL from the matching local tab when available.
  - ShellDeck uses the database in the connection string, or `shelldeck` if the string omits it. The database user needs read and write access to `shelldeck_state`.
  - The connection string stays in memory until ShellDeck restarts. Backups exclude workspace passwords, SSH sessions, and file previews. Loading preserves the passwords of matching local workspaces.

## File explorer and editor

The visible file explorer refreshes its current directory and expanded folders automatically. Changes made by terminal commands such as `git checkout` appear without pressing Refresh.

Open a file to use the full ShellDeck window for previewing or editing. The explorer moves alongside the editor, keeping its current folder and expanded folders. Drag the divider or focus it and use the arrow keys to resize the explorer. The scrollable top header highlights the selected tab and dims files outside the current folder and its subfolders. Dimmed tabs can still be selected, edited, saved, and closed. Press **Esc** or use the header’s close button to return to the workspace.

While a file preview is open, press **Cmd+Shift+F** (or **Ctrl+Shift+F**) to search file contents under the explorer folder. Select a result to open the file at its matching line. Search works on local files and over SSH with the connected user's permissions. It skips hidden entries, common dependency and build folders, binary files, and files over 512 KiB, and returns up to 100 matching lines. Search uses the saved contents of each file.

**Cmd-click** a name in the code editor to look for its declaration, or a relative import path to open its file. When several declarations match, ShellDeck lists the candidates. Declaration lookup covers common named declarations and relative imports, with results depending on the language and workspace scope.

## Gemini in ShellDeck Desktop

On macOS with Node.js 22.12 or later, use `shelldeck desktop` from an installation that includes optional dependencies. From the repository, run `npm install`, `npm run build:web`, and `npm run desktop`. The desktop launcher reuses an existing local ShellDeck server when available and keeps desktop browser data in its own profile.

Click **Gemini** in the workspace footer or press **Cmd+Shift+G** to open Gemini at the full size of the ShellDeck window. Press **Cmd+Shift+G** again, or use **View → Show or Hide Gemini**, to hide it and return focus to your workspace. Reopening the view resumes the same page. If Google disallows sign-in in the desktop view, open Gemini in your regular browser to use your signed-in session.

In the browser workspace, the **Gemini** button opens Gemini in a new browser tab. **Cmd+Shift+G** also opens it when the browser passes the shortcut through to ShellDeck.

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
