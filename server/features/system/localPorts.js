'use strict';

const { execFile } = require('node:child_process');
const { isIP } = require('node:net');
const { networkInterfaces } = require('node:os');
const { promisify } = require('node:util');

const runFile = promisify(execFile);

/** Returns the host portion of an IPv4, IPv6, or wildcard socket endpoint. */
function endpointHost(endpoint) {
  return endpoint.slice(0, endpoint.lastIndexOf(':')).replace(/^\[|\]$/g, '');
}

function isWildcard(address) {
  return address === '*' || address === '0.0.0.0' || address === '::';
}

/** Converts a numeric lsof socket record into a browser destination when TCP supports one. */
function formatBinding(socket, pid, command) {
  if (!socket.endpoint || !['TCP', 'UDP'].includes(socket.protocol)) return null;
  const separator = socket.endpoint.lastIndexOf(':');
  const port = Number(socket.endpoint.slice(separator + 1));
  if (separator < 1 || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  const address = endpointHost(socket.endpoint);
  const family = isIP(address);
  if (!family && address !== '*') return null;

  let host = address;
  if (isWildcard(address)) {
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

/**
 * Adds interface URLs for wildcard TCP listeners of the matching address family.
 * @param {ReturnType<typeof parseLocalPorts>} ports Local bindings.
 * @param {ReturnType<typeof networkInterfaces>} interfaces Current interface addresses.
 * @returns {Array<object>} Bindings, with LAN URLs where a matching address is available.
 */
function addLanPortUrls(ports, interfaces) {
  const addresses = Object.values(interfaces).flat().filter((entry) =>
    entry && !entry.internal && !entry.address.includes('%') &&
    !/^169\.254\.|^fe[89ab][0-9a-f]:/i.test(entry.address)
  );
  return ports.map((binding) => {
    const host = endpointHost(binding.address);
    if (!binding.url || !isWildcard(host)) return binding;
    const family = host === '::' || binding.family === 'IPv6' ? 6 : 4;
    const urls = addresses.filter(({ address }) => isIP(address) === family).map(({ address }) =>
      `http://${family === 6 ? `[${address}]` : address}:${binding.port}`
    );
    return { ...binding, lanUrls: [...new Set(urls)] };
  });
}

/** Lists sockets visible to the current user without probing any network hosts. */
async function listLocalPorts() {
  try {
    const { stdout } = await runFile('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-iUDP', '-FpcfPtn'], {
      maxBuffer: 8 * 1024 * 1024,
      timeout: 5000,
    });
    return addLanPortUrls(parseLocalPorts(stdout), networkInterfaces());
  } catch (error) {
    if (error.code === 1 && !error.stdout && !error.stderr) return [];
    throw error;
  }
}

module.exports = { addLanPortUrls, listLocalPorts, parseLocalPorts };
