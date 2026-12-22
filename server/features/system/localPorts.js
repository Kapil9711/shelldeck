'use strict';

const { execFile } = require('node:child_process');
const { isIP } = require('node:net');
const { promisify } = require('node:util');

const runFile = promisify(execFile);

/** Converts a numeric lsof socket record into a browser destination when TCP supports one. */
function formatBinding(socket, pid, command) {
  if (!socket.endpoint || !['TCP', 'UDP'].includes(socket.protocol)) return null;
  const separator = socket.endpoint.lastIndexOf(':');
  const port = Number(socket.endpoint.slice(separator + 1));
  if (separator < 1 || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  const address = socket.endpoint.slice(0, separator).replace(/^\[|\]$/g, '');
  const family = isIP(address);
  if (!family && address !== '*') return null;

  let host = address;
  if (address === '*' || address === '0.0.0.0' || address === '::') {
    host = family === 6 || socket.family === 'IPv6' ? '::1' : '127.0.0.1';
  }
  const urlHost = isIP(host) === 6 ? `[${host}]` : host;
  const url = socket.protocol === 'TCP' && !host.includes('%') ? `http://${urlHost}:${port}` : null;
  return { port, address: socket.endpoint, protocol: socket.protocol, family: socket.family, command, pid, url };
}

/**
 * Parses lsof field output into distinct TCP listeners and named UDP bindings.
 * @param {string} stdout Output from lsof with process and socket fields.
 * @returns {Array<{port: number, address: string, protocol: string, family: string, command: string, pid: number, url: string|null}>}
 */
function parseLocalPorts(stdout) {
  const bindings = new Map();
  let pid = 0;
  let command = '';
  let socket = {};
  function addSocket() {
    const binding = formatBinding(socket, pid, command);
    if (binding) {
      const key = JSON.stringify([binding.protocol, binding.address, binding.family, pid]);
      bindings.set(key, binding);
    }
    socket = {};
  }

  for (const line of stdout.split('\n')) {
    const field = line[0];
    const value = line.slice(1);
    switch (field) {
      case 'p':
        addSocket();
        pid = Number(value);
        command = '';
        break;
      case 'c': command = value; break;
      case 'f': addSocket(); break;
      case 't': socket.family = value; break;
      case 'P': socket.protocol = value; break;
      case 'n': socket.endpoint = value; break;
    }
  }
  addSocket();
  return [...bindings.values()].sort((a, b) => a.port - b.port || a.protocol.localeCompare(b.protocol) ||
    a.address.localeCompare(b.address) || a.pid - b.pid);
}

/** Lists sockets visible to the current user without probing any network hosts. */
async function listLocalPorts() {
  try {
    const { stdout } = await runFile('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-iUDP', '-FpcfPtn'], {
      maxBuffer: 8 * 1024 * 1024,
      timeout: 5000,
    });
    return parseLocalPorts(stdout);
  } catch (error) {
    if (error.code === 1 && !error.stdout && !error.stderr) return [];
    throw error;
  }
}

module.exports = { listLocalPorts, parseLocalPorts };
