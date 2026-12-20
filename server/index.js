'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const { getConfig } = require('./config/env');
const { attachLocalPty, getPtyCwd, isPtyBusy } = require('./features/terminal/ptyManager');
const { listLocalDir, readLocalPreview, writeLocalFile, ensureAiDoc } = require('./features/files/fileService');
const { connectSsh, attachSshShell, listSshDir, readSshPreview } = require('./features/ssh/sshService');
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

/**
 * Starts the ShellDeck HTTP + WebSocket server.
 */
async function startServer() {
  const config = getConfig();
  const app = express();
  app.use(express.json());

  // Token auth for all /api routes
  app.use('/api', (req, res, next) => {
    const token = req.headers['x-shelldeck-token'] || req.query.token;
    if (token !== config.token) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/system', (_req, res) => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    res.json({
      hostname: os.hostname(),
      platform: `${os.platform()} ${os.arch()}`,
      uptimeSec: Math.floor(os.uptime()),
      loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
      memUsedPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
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

  app.get('/api/processes', (_req, res) => {
    execFile('ps', ['-axo', 'pid=,pcpu=,pmem=,comm='], (err, stdout) => {
      if (err) return res.status(500).json({ error: err.message });
      const list = stdout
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
      res.json({ processes: list });
    });
  });

  app.post('/api/processes/kill', (req, res) => {
    const pid = Number(req.body?.pid);
    if (!Number.isFinite(pid) || pid <= 0) return res.status(400).json({ error: 'Invalid PID' });
    try {
      process.kill(pid, 'SIGTERM');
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

  app.get('/api/files', async (req, res) => {
    try {
      const { path: targetPath, sshId } = req.query;
      const data = sshId
        ? await listSshDir(String(sshId), targetPath ? String(targetPath) : '/')
        : await listLocalDir(targetPath ? String(targetPath) : undefined);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/files/raw', (req, res) => {
    const { path: filePath } = req.query;
    if (!filePath) return res.status(400).json({ error: 'Missing path' });
    res.sendFile(path.resolve(String(filePath)));
  });

  app.post('/api/files/write', async (req, res) => {
    try {
      const { path: filePath, content } = req.body;
      if (!filePath) return res.status(400).json({ error: 'Missing path' });
      res.json(await writeLocalFile(String(filePath), String(content ?? '')));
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
      const { path: filePath, sshId } = req.query;
      if (!filePath) return res.status(400).json({ error: 'Missing path' });
      const data = sshId
        ? await readSshPreview(String(sshId), String(filePath))
        : await readLocalPreview(String(filePath));
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/files/raw', (req, res) => {
    const { path: filePath } = req.query;
    if (!filePath) return res.status(400).json({ error: 'Missing path' });
    res.sendFile(path.resolve(String(filePath)));
  });

  app.post('/api/files/write', async (req, res) => {
    try {
      const { path: filePath, content } = req.body;
      if (!filePath) return res.status(400).json({ error: 'Missing path' });
      res.json(await writeLocalFile(String(filePath), String(content ?? '')));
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

  app.post('/api/ssh/connect', async (req, res) => {
    try {
      const id = crypto.randomUUID();
      const result = await connectSsh({ id, ...req.body });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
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

  app.get('/api/context', async (_req, res) => {
    try {
      res.json(await readContext());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/context/append', async (req, res) => {
    try {
      res.json(await appendContext(req.body.entry, req.body.source || 'user'));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/context/clear', async (_req, res) => {
    try {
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
      res.json(await readGlobalRules(target));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/rules', async (req, res) => {
    try {
      const target = req.body.target === 'codex' ? 'codex' : 'agy';
      res.json(await writeGlobalRules(target, req.body.content));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Serve static Next.js export
  const staticDir = path.join(__dirname, '..', 'web', 'out');
  app.use(express.static(staticDir));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, `http://${config.host}:${config.port}`);
    if (url.pathname !== '/ws/terminal' || url.searchParams.get('token') !== config.token) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const sshId = url.searchParams.get('sshId');
      const termId = url.searchParams.get('termId');
      const cwd = url.searchParams.get('cwd');
      if (sshId) {
        attachSshShell(sshId, ws);
      } else {
        attachLocalPty(ws, termId || undefined, cwd || undefined);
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
