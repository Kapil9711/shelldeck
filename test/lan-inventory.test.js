'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { createLanInventory, mergeLanDevices } = require('../server/features/system/lanInventory');

test('LAN discovery merges neighbor details and advertised HTTP and HTTPS links', () => {
  const neighbor = { ip: '192.168.1.10', name: 'Unknown Device', mac: '00:11:22:33:44:55', networkInterface: 'en0' };
  const web = { name: 'Dashboard', host: 'Device.local.', addresses: ['192.168.1.10', '2001:db8::1'], type: 'http', port: 8080 };
  const secure = { ...web, name: 'Settings', type: 'https', port: 443 };
  assert.deepEqual(mergeLanDevices([neighbor], [web, secure, web]), [{
    ...neighbor,
    name: 'device.local',
    hostname: 'device.local',
    webServices: [
      { name: 'Dashboard', url: 'http://192.168.1.10:8080' },
      { name: 'Settings', url: 'https://device.local:443' },
    ],
  }]);
  assert.equal(neighbor.name, 'Unknown Device');
});

test('LAN discovery accepts advertised IPv6 and local names and ignores unsupported records', () => {
  const web = { name: 'UI', type: 'http', port: 80 };
  assert.deepEqual(mergeLanDevices([], [
    { ...web, addresses: ['2001:db8::2'] },
    { ...web, addresses: ['fe80::1'], host: 'scoped.local' },
    { ...web, addresses: ['fe80::1'], host: 'outside.example' },
    { ...web, type: 'ssh', addresses: ['192.168.1.20'] },
    { ...web, port: 65536, addresses: ['192.168.1.20'] },
  ]).flatMap((device) => device.webServices.map((service) => service.url)), [
    'http://[2001:db8::2]:80', 'http://scoped.local:80',
  ]);
  assert.deepEqual(mergeLanDevices([], []), []);
});

test('LAN inventory refreshes without readers, avoids overlapping reads, and stops on shutdown', async (t) => {
  let reads = 0;
  let concurrent = 0;
  let maxConcurrent = 0;
  let closed = 0;
  let discoveries = 0;
  const inventory = createLanInventory({
    intervalMs: 5,
    listDevices: async () => {
      maxConcurrent = Math.max(maxConcurrent, ++concurrent);
      const count = ++reads;
      await delay(12);
      concurrent--;
      return [{ name: `Device ${count}`, ip: '192.168.1.10', mac: '00:11:22:33:44:55' }];
    },
    discover: () => {
      discoveries++;
      return { refresh() {}, services: () => [], close: () => { closed++; } };
    },
  });
  t.after(() => inventory.close());

  const initialized = await Promise.all([inventory.read(), inventory.read()]);
  assert.equal(discoveries, 1);
  assert.deepEqual(initialized[0], initialized[1]);
  for (let attempt = 0; reads < 3 && attempt < 40; attempt++) await delay(5);
  assert.ok(reads >= 3);
  assert.equal(maxConcurrent, 1);
  inventory.close();
  inventory.close();
  const stoppedAt = reads;
  await delay(20);
  assert.equal(reads, stoppedAt);
  assert.equal(closed, 1);
  assert.deepEqual(await inventory.read(), []);
});

test('LAN inventory retains neighbors when Bonjour is unavailable and a refresh fails', async (t) => {
  let reads = 0;
  const inventory = createLanInventory({
    intervalMs: 5,
    discover() { throw new Error('Multicast unavailable'); },
    async listDevices() {
      if (++reads > 1) throw new Error('Neighbor cache unavailable');
      return [{ ip: '192.168.1.10', name: 'Cached device' }];
    },
  });
  t.after(() => inventory.close());
  const initial = await inventory.read();
  for (let attempt = 0; reads < 2 && attempt < 40; attempt++) await delay(5);
  assert.ok(reads >= 2);
  assert.deepEqual(await inventory.read(), initial);
});
