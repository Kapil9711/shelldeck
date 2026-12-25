'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const { getConfig } = require('./config/env');
const { attachLocalPty, getPtyCwd, isPtyBusy } = require('./features/terminal/ptyManager');
const { readSearchFile, searchContent } = require('./features/files/contentSearch');
const { listLocalDir, readLocalPreview, writeLocalFile, ensureAiDoc, renameLocalEntry, copyLocalEntry, moveLocalEntry, trashLocalEntry, readSystemClipboardFiles, searchFiles } = require('./features/files/fileService');
const { connectSsh, attachSshShell, setSudoPassword, listSshDir, readSshPreview, writeSshFile, createSshEntry, renameSshEntry, searchSshFiles, searchSshContent, execSshCommand, listProfiles, saveProfile, deleteProfile } = require('./features/ssh/sshService');
const {
  getGitStatus,
  stageFile,
  unstageFile,
  stageAll,
  commitChanges,
  getGitFileDiff,
  getGitDetails,
  checkoutRef,
  renameBranch,
  deleteBranch,
} = require('./features/git/gitService');
const { readContext, appendContext, clearContext, appendCompressedLog } = require('./features/context/contextService');
const { readGlobalRules, writeGlobalRules } = require('./features/context/rulesService');
const { createLanInventory } = require('./features/system/lanInventory');
const { listLocalPorts } = require('./features/system/localPorts');
const { createMongoWorkspace } = require('./features/system/mongoWorkspace');
const {
  listEmulators,
  startEmulatorHeadless,
  stopEmulator,
  openScrcpy,
  setDeviceState,
  captureEmulatorScreen,
  sendEmulatorInput,
} = require('./features/emulator/emulatorService');

/**
 * Starts the ShellDeck HTTP + WebSocket server.
 */
async function startServer() {
  const config = getConfig();
  const app = express();

  // Token auth for all /api routes
  app.use('/api', (req, res, next) => {
    const token = req.headers['x-shelldeck-token'] || req.query.token;
    if (token !== config.token) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  });
  const mongoWorkspace = createMongoWorkspace();
  const lanInventory = createLanInventory();
  app.use('/api/state/mongodb', mongoWorkspace.router);
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/system', async (req, res) => {
    const sshId = req.query.sshId ? String(req.query.sshId) : '';
    if (sshId) {
      try {
        const out = await execSshCommand(
          sshId,
          'hostname && uname -srm && nproc && cat /proc/loadavg && free -m'
        );
        const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
        const hostname = lines[0] || 'remote';
        const platform = lines[1] || 'Linux';
        const cpus = Number(lines[2]) || 1;
        const loadParts = (lines[3] || '').split(/\s+/);
        const loadAvg = loadParts.slice(0, 3).map((n) => Number(n) || 0);
        const memLine = lines.find((l) => l.startsWith('Mem:')) || '';
        const memParts = memLine.split(/\s+/);
        const totalMb = Number(memParts[1]) || 1;
        const usedMb = Number(memParts[2]) || 0;
        return res.json({
          hostname,
          platform,
          cpus,
          cpuModel: 'Remote CPU',
          uptimeSec: 0,
          loadAvg,
          memUsedPct: Math.round((usedMb / totalMb) * 100),
          memUsedGb: Number((usedMb / 1024).toFixed(2)),
          memTotalGb: Number((totalMb / 1024).toFixed(1)),
        });
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const cpuList = os.cpus();
    res.json({
      hostname: os.hostname(),
      platform: `${os.platform()} ${os.arch()}`,
      cpus: cpuList.length,
      cpuModel: cpuList[0]?.model || 'CPU',
      uptimeSec: Math.floor(os.uptime()),
      loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
      memUsedPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
      memUsedGb: Number(((totalMem - freeMem) / 1024 ** 3).toFixed(2)),
      memTotalGb: Number((totalMem / 1024 ** 3).toFixed(1)),
    });
  });

  app.get('/api/system/has-vscode', (_req, res) => {
    execFile('which', ['code'], (err) => {
      const hasApp = fs.existsSync('/Applications/Visual Studio Code.app');
      res.json({ available: !err || hasApp });
    });
  });

  app.post('/api/system/open-vscode', (req, res) => {
    const filePath = req.body?.path ? path.resolve(String(req.body.path)) : '';
    if (!filePath) return res.status(400).json({ error: 'Missing path' });
    execFile('code', [filePath], (err) => {
      if (err) {
        execFile('open', ['-a', 'Visual Studio Code', filePath], (openErr) => {
          if (openErr) return res.status(400).json({ error: openErr.message });
          res.json({ ok: true });
        });
        return;
      }
      res.json({ ok: true });
    });
  });

  app.get('/api/processes', async (req, res) => {
    const sshId = req.query.sshId ? String(req.query.sshId) : '';
    const parsePs = (stdout) =>
      stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const parts = line.trim().split(/\s+/);
          const pid = Number(parts[0]);
          const cpu = Number(parts[1]) || 0;
          const mem = Number(parts[2]) || 0;
          const name = parts.slice(3).join(' ');
          return { pid, cpu, mem, name };
        })
        .filter((p) => Number.isFinite(p.pid) && p.name);

    if (sshId) {
      try {
        const out = await execSshCommand(sshId, 'ps -eo pid=,pcpu=,pmem=,comm=');
        return res.json({ processes: parsePs(out) });
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }

    execFile('ps', ['-axo', 'pid=,pcpu=,pmem=,comm='], (err, stdout) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ processes: parsePs(stdout) });
    });
  });

  app.post('/api/processes/kill', async (req, res) => {
    const pid = Number(req.body?.pid);
    const sshId = req.body?.sshId ? String(req.body.sshId) : '';
    if (!Number.isFinite(pid) || pid <= 0) return res.status(400).json({ error: 'Invalid PID' });
    try {
      if (sshId) {
        await execSshCommand(sshId, `kill -TERM ${pid}`);
      } else {
        process.kill(pid, 'SIGTERM');
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/processes/:pid', (req, res) => {
    const pid = Number(req.params.pid);
    if (!Number.isFinite(pid) || pid <= 0) return res.status(400).json({ error: 'Invalid PID' });

    const run = (cmd, args) =>
      new Promise((resolve) => {
        execFile(cmd, args, (err, stdout) => resolve(err ? '' : stdout));
      });

    Promise.all([
      run('ps', ['-p', String(pid), '-o', 'pid=,ppid=,user=,stat=,etime=,pcpu=,pmem=,command=']),
      run('ps', ['-M', '-p', String(pid)]),
      run('lsof', ['-nP', '-i', '-a', '-p', String(pid)]),
      run('ps', ['eww', '-p', String(pid)]),
    ]).then(([infoOut, threadsOut, lsofOut, envOut]) => {
      const infoParts = infoOut.trim().split(/\s+/);
      const threads = Math.max(1, threadsOut.split('\n').filter(Boolean).length - 1);
      const ports = lsofOut
        .split('\n')
        .filter((l) => l.includes('LISTEN') || l.includes('TCP') || l.includes('UDP'))
        .map((l) => l.trim());
      const envLine = envOut.split('\n')[1] || '';
      res.json({
        pid,
        ppid: infoParts[1] || '-',
        user: infoParts[2] || '-',
        stat: infoParts[3] || '-',
        etime: infoParts[4] || '-',
        cpu: infoParts[5] || '0',
        mem: infoParts[6] || '0',
        command: infoParts.slice(7).join(' ') || '-',
        threads,
        ports,
        env: envLine.trim(),
      });
    });
  });

  app.get('/api/terminal/cwd', async (req, res) => {
    const { termId } = req.query;
    const cwd = await getPtyCwd(termId ? String(termId) : '');
    res.json({ cwd });
  });

  app.get('/api/terminal/status', async (req, res) => {
    const termId = req.query.termId ? String(req.query.termId) : '';
    const [cwd, busy] = await Promise.all([getPtyCwd(termId), isPtyBusy(termId)]);
    const hasPackageJson = fs.existsSync(path.join(path.resolve(cwd), 'package.json'));
    const gitStatus = await getGitStatus(cwd).catch(() => ({ isRepo: false }));
    res.json({ cwd, busy, hasPackageJson, isGit: Boolean(gitStatus.isRepo) });
  });

  app.get('/api/scripts', async (req, res) => {
    try {
      const cwd = req.query.cwd ? String(req.query.cwd) : os.homedir();
      const pkgPath = path.join(path.resolve(cwd), 'package.json');
      const raw = await fs.promises.readFile(pkgPath, 'utf8');
      const pkg = JSON.parse(raw);
      res.json({ hasPackageJson: true, scripts: pkg.scripts || {} });
    } catch {
      res.json({ hasPackageJson: false, scripts: {} });
    }
  });

  function sendFileError(res, err) {
    if (err && err.code === 'SUDO_PASSWORD_REQUIRED') {
      return res.status(403).json({ error: err.message, code: err.code });
    }
    return res.status(400).json({ error: err.message });
  }

  app.get('/api/files', async (req, res) => {
    try {
      const { path: targetPath, sshId, sudo } = req.query;
      const data = sshId
        ? await listSshDir(String(sshId), targetPath ? String(targetPath) : '/', sudo === 'true')
        : await listLocalDir(targetPath ? String(targetPath) : undefined);
      res.json(data);
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.get('/api/files/search', async (req, res) => {
    const { path: root, q, sshId, hidden, sudo } = req.query;
    if (typeof root !== 'string' || !root || typeof q !== 'string' || !q.trim()) {
      return res.status(400).json({ error: 'A folder and file name are required.' });
    }
    const request = new AbortController();
    res.once('close', () => request.abort());
    try {
      const showHidden = hidden === 'true';
      const result = sshId
        ? await searchSshFiles(String(sshId), root, q, showHidden, request.signal, sudo === 'true')
        : await searchFiles(root, q, showHidden, async (dir) => (await listLocalDir(dir, false)).entries, request.signal);
      if (!request.signal.aborted) res.json(result);
    } catch (err) {
      if (!request.signal.aborted) sendFileError(res, err);
    }
  });

  app.get('/api/files/content-search', async (req, res) => {
    const { path: root, q, sshId, definitions } = req.query;
    if (typeof root !== 'string' || !root || typeof q !== 'string' || !q.trim() || q.length > 256) {
      return res.status(400).json({ error: 'Enter a search query of 1–256 characters and select a folder.' });
    }
    const request = new AbortController();
    res.once('close', () => request.abort());
    const options = { root, query: q.trim(), definitions: definitions === 'true', signal: request.signal };
    try {
      const result = sshId
        ? await searchSshContent(String(sshId), options)
        : await searchContent({
          ...options,
          readEntries: async (dir) => (await listLocalDir(dir, false)).entries,
          readFile: readSearchFile,
        });
      if (!request.signal.aborted) res.json(result);
    } catch (err) {
      if (!request.signal.aborted) sendFileError(res, err);
    }
  });

  app.post('/api/files/rename', async (req, res) => {
    const { path: filePath, name, sshId, sudo } = req.body;
    if (typeof filePath !== 'string') return res.status(400).json({ error: 'Missing path.' });
    try {
      const result = sshId
        ? await renameSshEntry(String(sshId), filePath, name, Boolean(sudo))
        : await renameLocalEntry(filePath, name);
      res.json(result);
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.post('/api/files/copy', async (req, res) => {
    const { sourcePath, targetDir, sshId } = req.body || {};
    if (sshId) return res.status(400).json({ error: 'Copy/paste is only available for local files.' });
    if (typeof sourcePath !== 'string' || typeof targetDir !== 'string') {
      return res.status(400).json({ error: 'Missing sourcePath or targetDir.' });
    }
    try {
      res.json(await copyLocalEntry(sourcePath, targetDir));
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.post('/api/files/move', async (req, res) => {
    const { sourcePath, targetDir, sshId } = req.body || {};
    if (sshId) return res.status(400).json({ error: 'Drag-to-move is only available for local files.' });
    if (typeof sourcePath !== 'string' || typeof targetDir !== 'string') {
      return res.status(400).json({ error: 'Missing sourcePath or targetDir.' });
    }
    try {
      res.json(await moveLocalEntry(sourcePath, targetDir));
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.post('/api/files/trash', async (req, res) => {
    const { path: filePath, sshId } = req.body || {};
    if (sshId) return res.status(400).json({ error: 'Move to Bin is only available for local files.' });
    if (typeof filePath !== 'string') return res.status(400).json({ error: 'Missing path.' });
    try {
      res.json(await trashLocalEntry(filePath));
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.get('/api/files/clipboard', async (_req, res) => {
    try {
      res.json(await readSystemClipboardFiles());
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.post('/api/files/reveal', async (req, res) => {
    const { path: filePath, sshId } = req.body || {};
    if (sshId) return res.status(400).json({ error: 'Reveal in Finder is only available for local files.' });
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return res.status(400).json({ error: 'Missing path.' });
    }
    const target = path.resolve(filePath);
    let isDir = false;
    try {
      isDir = (await fs.promises.stat(target)).isDirectory();
    } catch {
      return res.status(400).json({ error: 'Path does not exist.' });
    }
    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
    const args = process.platform === 'darwin'
      ? (isDir ? [target] : ['-R', target])
      : process.platform === 'win32'
        ? (isDir ? [target] : [`/select,${target}`])
        : [isDir ? target : path.dirname(target)];
    execFile(cmd, args, (err) => {
      if (err) return res.status(400).json({ error: err.message || 'Could not reveal in Finder.' });
      res.json({ ok: true });
    });
  });

  app.get('/api/files/raw', (req, res) => {
    const { path: filePath } = req.query;
    if (!filePath) return res.status(400).json({ error: 'Missing path' });
    res.sendFile(path.resolve(String(filePath)));
  });

  app.post('/api/files/write', async (req, res) => {
    try {
      const { path: filePath, content, sshId } = req.body;
      if (!filePath) return res.status(400).json({ error: 'Missing path' });
      const data = sshId
        ? await writeSshFile(String(sshId), String(filePath), String(content ?? ''))
        : await writeLocalFile(String(filePath), String(content ?? ''));
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/files/create', async (req, res) => {
    try {
      const { parentPath, name, isDirectory, sshId } = req.body;
      if (!parentPath || !name) return res.status(400).json({ error: 'Missing parentPath or name' });
      if (sshId) {
        const target = path.posix.join(String(parentPath), String(name));
        res.json(await createSshEntry(String(sshId), target, Boolean(isDirectory)));
      } else {
        const target = path.join(path.resolve(String(parentPath)), String(name));
        if (isDirectory) await fs.promises.mkdir(target, { recursive: true });
        else await fs.promises.writeFile(target, '', 'utf8');
        res.json({ ok: true, path: target });
      }
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/files/ensure-ai-doc', async (req, res) => {
    try {
      const { cwd, filename } = req.body;
      res.json(await ensureAiDoc(cwd, filename));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/files/preview', async (req, res) => {
    try {
      const { path: filePath, sshId, sudo } = req.query;
      if (!filePath) return res.status(400).json({ error: 'Missing path' });
      const data = sshId
        ? await readSshPreview(String(sshId), String(filePath), sudo === 'true')
        : await readLocalPreview(String(filePath));
      res.json(data);
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.get('/api/files/raw', (req, res) => {
    const { path: filePath } = req.query;
    if (!filePath) return res.status(400).json({ error: 'Missing path' });
    res.sendFile(path.resolve(String(filePath)));
  });

  app.post('/api/files/write', async (req, res) => {
    try {
      const { path: filePath, content, sshId, sudo } = req.body;
      if (!filePath) return res.status(400).json({ error: 'Missing path' });
      const data = sshId
        ? await writeSshFile(String(sshId), String(filePath), String(content ?? ''), Boolean(sudo))
        : await writeLocalFile(String(filePath), String(content ?? ''));
      res.json(data);
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.post('/api/files/create', async (req, res) => {
    try {
      const { parentPath, name, isDirectory, sshId, sudo } = req.body;
      if (!parentPath || !name) return res.status(400).json({ error: 'Missing parentPath or name' });
      if (sshId) {
        const target = path.posix.join(String(parentPath), String(name));
        res.json(await createSshEntry(String(sshId), target, Boolean(isDirectory), Boolean(sudo)));
      } else {
        const target = path.join(path.resolve(String(parentPath)), String(name));
        if (isDirectory) await fs.promises.mkdir(target, { recursive: true });
        else await fs.promises.writeFile(target, '', 'utf8');
        res.json({ ok: true, path: target });
      }
    } catch (err) {
      sendFileError(res, err);
    }
  });

  app.post('/api/files/ensure-ai-doc', async (req, res) => {
    try {
      const { cwd, filename } = req.body;
      res.json(await ensureAiDoc(cwd, filename));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ssh/connect', async (req, res) => {
    try {
      const id = crypto.randomUUID();
      const result = await connectSsh({ id, ...req.body });
      if (req.body.saveProfile) {
        await saveProfile(req.body);
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ssh/sudo-password', (req, res) => {
    try {
      const { sshId, password } = req.body || {};
      if (!sshId || typeof password !== 'string') {
        return res.status(400).json({ error: 'Missing sshId or password' });
      }
      setSudoPassword(String(sshId), password);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/ssh/profiles', async (_req, res) => {
    res.json({ profiles: await listProfiles() });
  });

  app.delete('/api/ssh/profiles/:id', async (req, res) => {
    res.json({ profiles: await deleteProfile(req.params.id) });
  });

  app.get('/api/docker/containers', (_req, res) => {
    execFile('docker', ['ps', '--format', '{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}'], (err, stdout) => {
      if (err) return res.json({ containers: [], error: err.message });
      const containers = stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [id, name, image, status] = line.split('|');
          return { id, name, image, status };
        });
      res.json({ containers });
    });
  });

  app.get('/api/emulators', async (_req, res) => {
    try {
      res.json(await listEmulators());
    } catch (err) {
      res.status(500).json({ error: err.message || 'Failed to list emulators.' });
    }
  });

  app.post('/api/emulators/start', (req, res) => {
    try {
      res.json(startEmulatorHeadless(req.body?.name));
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to start emulator.' });
    }
  });

  app.post('/api/emulators/stop', async (req, res) => {
    try {
      res.json(await stopEmulator(req.body?.serial));
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to stop emulator.' });
    }
  });

  app.post('/api/emulators/scrcpy', async (req, res) => {
    try {
      res.json(await openScrcpy(req.body?.serial, req.body?.alignLeft !== false));
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to launch scrcpy.' });
    }
  });

  app.post('/api/emulators/device-state', async (req, res) => {
    try {
      res.json(await setDeviceState(req.body?.serial, req.body?.stateId));
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to switch device state.' });
    }
  });

  app.get('/api/emulators/screen', async (req, res) => {
    const serial = String(req.query.serial || '');
    try {
      const png = await captureEmulatorScreen(serial);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      res.send(png);
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to capture emulator screen.' });
    }
  });

  app.post('/api/emulators/input', async (req, res) => {
    try {
      res.json(await sendEmulatorInput(req.body?.serial, req.body?.action));
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to send input.' });
    }
  });

  app.get('/api/ports', async (req, res) => {
    const sshId = req.query.sshId ? String(req.query.sshId) : '';
    if (sshId) {
      try {
        const out = await execSshCommand(sshId, 'ss -tulpn 2>/dev/null || netstat -tulpn 2>/dev/null');
        const seen = new Set();
        const ports = [];
        for (const line of out.split('\n').slice(1)) {
          const m = line.match(/:(\d+)\s/);
          if (m) {
            const port = Number(m[1]);
            if (!seen.has(port)) {
              seen.add(port);
              ports.push({ port, command: 'remote', pid: 0 });
            }
          }
        }
        return res.json({ ports: ports.sort((a, b) => a.port - b.port) });
      } catch {
        return res.status(503).json({ error: 'Could not read SSH host ports.' });
      }
    }

    try {
      res.json({ ports: await listLocalPorts() });
    } catch {
      res.status(503).json({ error: 'Could not read local ports.' });
    }
  });

  app.get('/api/network/devices', async (_req, res) => {
    try {
      res.json({ devices: await lanInventory.read() });
    } catch {
      res.status(503).json({ error: 'Could not read local network devices.' });
    }
  });

  app.get('/api/network/scan', async (req, res) => {
    const ip = req.query.ip ? String(req.query.ip) : '';
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return res.status(400).json({ error: 'Invalid IP' });
    const commonPorts = [22, 80, 443, 3000, 3001, 4312, 5000, 5173, 8000, 8080, 8443, 27017];
    const checkPort = (port) =>
      new Promise((resolve) => {
        const sock = net.connect({ host: ip, port, timeout: 400 }, () => {
          sock.destroy();
          resolve(port);
        });
        sock.on('error', () => resolve(null));
        sock.on('timeout', () => {
          sock.destroy();
          resolve(null);
        });
      });
    const results = await Promise.all(commonPorts.map(checkPort));
    res.json({ ip, openPorts: results.filter((p) => p !== null) });
  });

  app.get('/api/git/status', async (req, res) => {
    try {
      const cwd = req.query.cwd ? String(req.query.cwd) : undefined;
      res.json(await getGitStatus(cwd));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/stage', async (req, res) => {
    try {
      await stageFile(req.body.cwd, req.body.filePath);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/unstage', async (req, res) => {
    try {
      await unstageFile(req.body.cwd, req.body.filePath);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/stage-all', async (req, res) => {
    try {
      await stageAll(req.body.cwd);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/commit', async (req, res) => {
    try {
      await commitChanges(req.body.cwd, req.body.message);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/git/diff', async (req, res) => {
    try {
      const cwd = req.query.cwd ? String(req.query.cwd) : undefined;
      const filePath = req.query.filePath ? String(req.query.filePath) : '';
      const staged = req.query.staged === 'true';
      res.json(await getGitFileDiff(cwd, filePath, staged));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/git/details', async (req, res) => {
    try {
      const cwd = req.query.cwd ? String(req.query.cwd) : undefined;
      res.json(await getGitDetails(cwd));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/checkout', async (req, res) => {
    try {
      await checkoutRef(req.body.cwd, req.body.ref);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/branch/rename', async (req, res) => {
    try {
      await renameBranch(req.body.cwd, req.body.oldName, req.body.newName);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/git/branch/delete', async (req, res) => {
    try {
      await deleteBranch(req.body.cwd, req.body.name);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/context', async (req, res) => {
    try {
      const sshId = req.query.sshId ? String(req.query.sshId) : '';
      if (sshId) {
        await execSshCommand(sshId, 'mkdir -p ~/.shelldeck && [ -f ~/.shelldeck/context.md ] || echo "# ShellDeck Shared AI Context\n" > ~/.shelldeck/context.md');
        return res.json(await readSshPreview(sshId, '~/.shelldeck/context.md'));
      }
      res.json(await readContext());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/context/append', async (req, res) => {
    try {
      const { entry, source, sshId } = req.body;
      if (sshId) {
        const cur = await readSshPreview(String(sshId), '~/.shelldeck/context.md').catch(() => ({ content: '# ShellDeck Shared AI Context\n\n' }));
        const nextContent = `${cur.content}\n## [${source || 'user'}] ${new Date().toISOString()}\n${String(entry || '').trim()}\n`;
        return res.json(await writeSshFile(String(sshId), cur.path || '~/.shelldeck/context.md', nextContent));
      }
      res.json(await appendContext(entry, source || 'user'));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/context/clear', async (req, res) => {
    try {
      const sshId = req.body?.sshId ? String(req.body.sshId) : '';
      if (sshId) {
        const cur = await readSshPreview(sshId, '~/.shelldeck/context.md').catch(() => ({ path: '~/.shelldeck/context.md' }));
        return res.json(await writeSshFile(sshId, cur.path, '# ShellDeck Shared AI Context\n\n'));
      }
      res.json(await clearContext());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/context/compress-log', async (req, res) => {
    try {
      res.json(await appendCompressedLog(req.body.rawLog, req.body.source || 'terminal'));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/rules', async (req, res) => {
    try {
      const target = req.query.target === 'codex' ? 'codex' : 'agy';
      const sshId = req.query.sshId ? String(req.query.sshId) : '';
      if (sshId) {
        const rel = target === 'codex' ? '~/.codex/AGENTS.md' : '~/.gemini/GEMINI.md';
        const dir = target === 'codex' ? '~/.codex' : '~/.gemini';
        await execSshCommand(sshId, `mkdir -p ${dir} && [ -f ${rel} ] || echo "# Global Rules\n" > ${rel}`);
        return res.json(await readSshPreview(sshId, rel));
      }
      res.json(await readGlobalRules(target));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/rules', async (req, res) => {
    try {
      const target = req.body.target === 'codex' ? 'codex' : 'agy';
      const sshId = req.body.sshId ? String(req.body.sshId) : '';
      if (sshId) {
        const rel = target === 'codex' ? '~/.codex/AGENTS.md' : '~/.gemini/GEMINI.md';
        const cur = await readSshPreview(sshId, rel).catch(() => ({ path: rel }));
        return res.json(await writeSshFile(sshId, cur.path, req.body.content));
      }
      res.json(await writeGlobalRules(target, req.body.content));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Serve static Next.js export
  const staticDir = path.join(__dirname, '..', 'web', 'out');
  app.use(express.static(staticDir));

  const server = http.createServer(app);
  server.once('close', () => {
    lanInventory.close();
    void mongoWorkspace.close();
  });
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, `http://${config.host}:${config.port}`);
    if (url.pathname !== '/ws/terminal' || url.searchParams.get('token') !== config.token) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const sshId = url.searchParams.get('sshId');
      const dockerId = url.searchParams.get('dockerId');
      const termId = url.searchParams.get('termId');
      const cwd = url.searchParams.get('cwd');
      const skipHistory = url.searchParams.get('reconnect') === '1';
      if (sshId) {
        attachSshShell(sshId, ws, cwd || undefined, termId || undefined, skipHistory);
      } else if (dockerId) {
        const pty = require('node-pty');
        const proc = pty.spawn('docker', ['exec', '-it', dockerId, '/bin/sh', '-c', 'command -v bash >/dev/null && exec bash || exec sh'], {
          name: 'xterm-256color',
          cols: 100,
          rows: 30,
          env: process.env,
        });
        proc.onData((data) => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ type: 'data', data })));
        proc.onExit(() => ws.readyState === ws.OPEN && ws.close());
        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'data') proc.write(msg.data);
            else if (msg.type === 'resize') proc.resize(Math.max(10, msg.cols), Math.max(4, msg.rows));
          } catch {}
        });
        ws.on('close', () => proc.kill());
      } else {
        attachLocalPty(ws, termId || undefined, cwd || undefined, { skipHistory });
      }
    });
  });

  await new Promise((resolve) => {
    server.listen(config.port, config.host, resolve);
  });

  const url = `http://${config.host}:${config.port}/?token=${config.token}`;
  fs.writeFileSync(path.join(os.tmpdir(), 'shelldeck-session.json'), JSON.stringify({ url }), 'utf8');

  return {
    server,
    url,
  };
}

if (require.main === module) {
  startServer().then(({ url }) => console.log(`ShellDeck listening at ${url}`));
}

module.exports = { startServer };
