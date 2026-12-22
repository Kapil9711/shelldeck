'use strict';

const { execFile } = require('node:child_process');
const { lookupService } = require('node:dns/promises');
const { isIPv4 } = require('node:net');
const { promisify } = require('node:util');

const run = promisify(execFile);

async function listLanDevices() {
  const { stdout } = await run('arp', ['-an'], { timeout: 2000 });
  const devices = new Map();
  for (const line of stdout.split('\n')) {
    const entry = line.match(/\(([^)]+)\)\s+at\s+([\da-f]{1,2}(?::[\da-f]{1,2}){5})(?=\s|$)(?:\s+on\s+(\S+))?/i);
    if (!entry) continue;
    const [, ip, mac, networkInterface] = entry;
    // Ignore broadcast and multicast MAC addresses.
    if (!isIPv4(ip) || (parseInt(mac.split(':')[0], 16) & 1)) continue;
    devices.set(ip, { name: 'Unknown Device', ip, mac: mac.toLowerCase(), networkInterface });
  }

  // The system resolver can use local DNS and mDNS where configured.
  // Return the addresses even if hostname resolution takes too long.
  const neighbors = devices.values();
  let expired = false;
  let timer;
  async function resolveNames() {
    for (const device of neighbors) {
      if (expired) return;
      try {
        const { hostname } = await lookupService(device.ip, 0);
        if (!expired && hostname && hostname !== device.ip) {
          device.name = hostname.replace(/\.$/, '');
        }
      } catch {
        // Some devices do not advertise a hostname.
      }
    }
  }

  try {
    await Promise.race([
      new Promise((resolve) => { timer = setTimeout(resolve, 1200); }),
      Promise.all(Array.from({ length: Math.min(devices.size, 4) }, resolveNames)),
    ]);
  } finally {
    expired = true;
    clearTimeout(timer);
  }
  return [...devices.values()].sort((a, b) => a.ip.localeCompare(b.ip, 'en', { numeric: true }));
}

module.exports = { listLanDevices };
