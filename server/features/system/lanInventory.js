'use strict';

const { isIP } = require('node:net');
const { Bonjour } = require('bonjour-service');
const { listLanDevices } = require('./networkDevices');

const POLL_INTERVAL_MS = 30_000;

/** Starts DNS-SD browsing for advertised HTTP and HTTPS services. */
function browseWebServices() {
  const bonjour = new Bonjour(undefined, () => {});
  const browsers = ['http', 'https'].map((type) => bonjour.find({ type, protocol: 'tcp' }));
  return {
    services: () => browsers.flatMap((browser) => browser.services),
    refresh() {
      for (const browser of browsers) {
        browser.expire();
        browser.update();
      }
    },
    close() {
      for (const browser of browsers) browser.stop();
      bonjour.destroy();
    },
  };
}

/**
 * Combines observed LAN neighbors with advertised web services.
 * @param {Array<object>} neighbors Neighbor-cache records.
 * @param {Array<object>} services DNS-SD advertisements.
 * @returns {Array<object>} Devices with copyable web-service URLs.
 */
function mergeLanDevices(neighbors, services) {
  const devices = new Map(neighbors.map((device) => [device.ip, { ...device, webServices: [] }]));
  for (const service of services) {
    const { type, port } = service;
    if (!['http', 'https'].includes(type) || !Number.isInteger(port) || port < 1 || port > 65535) continue;
    const hostname = typeof service.host === 'string' ? service.host.replace(/\.$/, '').toLowerCase() : '';
    const localName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+local$/.test(hostname) ? hostname : null;
    const addresses = (service.addresses || []).filter((address) => isIP(address) && !address.includes('%') &&
      !/^fe[89ab][0-9a-f]:/i.test(address) && !/^169\.254\./.test(address));
    const ip = addresses.find((address) => devices.has(address)) ??
      addresses.find((address) => isIP(address) === 4) ?? addresses[0] ?? null;
    const key = ip ?? localName;
    if (!key) continue;

    const host = type === 'https' && localName ? localName : key;
    const url = `${type}://${isIP(host) === 6 ? `[${host}]` : host}:${port}`;
    const device = devices.get(key) ?? { name: 'Unknown Device', ip, mac: null, webServices: [] };
    if (localName) device.hostname = localName;
    if (device.name === 'Unknown Device') device.name = localName || service.name || ip;
    if (!device.webServices.some((entry) => entry.url === url)) {
      device.webServices.push({ name: service.name, url });
    }
    devices.set(key, device);
  }
  return [...devices.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([, device]) => device);
}

/**
 * Keeps one LAN inventory per ShellDeck server after the first request.
 * @param {object} [options] Optional discovery, neighbor reader, and interval overrides.
 * @returns {{read: Function, close: Function}} Inventory reader and shutdown hook.
 */
function createLanInventory({ listDevices = listLanDevices, discover = browseWebServices, intervalMs = POLL_INTERVAL_MS } = {}) {
  let discovery;
  let neighbors = [];
  let pending;
  let timer;
  let stopped = false;
  let neighborReadFailed = false;

  function refresh() {
    if (pending || stopped) return pending;
    discovery?.refresh();
    pending = listDevices().then((devices) => {
      if (!stopped) {
        neighbors = devices;
        neighborReadFailed = false;
      }
    }).catch(() => {
      neighborReadFailed = true;
    }).finally(() => { pending = undefined; });
    return pending;
  }

  return {
    async read() {
      if (stopped) return [];
      if (!timer) {
        try { discovery = discover(); } catch { /* Neighbor discovery can still run. */ }
        const first = refresh();
        timer = setInterval(refresh, intervalMs);
        timer.unref();
        await first;
      } else if (pending && !neighbors.length) {
        await pending;
      }
      if (stopped) return [];
      const devices = mergeLanDevices(neighbors, discovery?.services() ?? []);
      if (neighborReadFailed && !discovery && !devices.length) throw new Error('Could not read LAN devices.');
      return devices;
    },
    close() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      discovery?.close();
    },
  };
}

module.exports = { createLanInventory, mergeLanDevices };
