'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseLocalPorts } = require('../server/features/system/localPorts');

test('local ports preserve concrete addresses, wildcard families and process names', () => {
  const input = [
    'p44', 'cLocal Dev Server', 'f3', 'tIPv4', 'PTCP', 'n*:3000',
    'f4', 'tIPv6', 'PTCP', 'n*:3000', 'f5', 'tIPv6', 'PTCP', 'n[::1]:3001',
    'f6', 'tIPv4', 'PTCP', 'n192.168.1.10:5173', 'f7', 'tIPv6', 'PTCP', 'n[fe80::1%en0]:8000',
    'f8', 'tIPv4', 'PUDP', 'n*:5353', 'p45', 'cAnother server', 'f3', 'tIPv4', 'PTCP', 'n*:3000',
  ].join('\n');
  const ports = parseLocalPorts(input);

  assert.deepEqual(ports.map(({ url }) => url), [
    'http://127.0.0.1:3000', 'http://[::1]:3000', 'http://127.0.0.1:3000',
    'http://[::1]:3001', 'http://192.168.1.10:5173', null, null,
  ]);
  assert.deepEqual(ports.filter(({ port }) => port === 3000).map(({ pid }) => pid), [44, 44, 45]);
  assert.equal(ports[0].command, 'Local Dev Server');
  assert.deepEqual(ports.find(({ protocol }) => protocol === 'UDP'), {
    port: 5353, address: '*:5353', protocol: 'UDP', family: 'IPv4', command: 'Local Dev Server', pid: 44, url: null,
  });
});

test('local ports skip connected peers, unbound sockets and invalid records', () => {
  const input = [
    'p42', 'cTest', 'f3', 'tIPv4', 'PUDP', 'n127.0.0.1:2222->127.0.0.1:3333',
    'f4', 'tIPv4', 'PUDP', 'n*:*', 'f5', 'tIPv4', 'PTCP', 'n127.0.0.1:65536',
    'f6', 'tIPv4', 'PTCP', 'nnot-an-ip:3000', 'f7', 'tIPv4', 'PTCP', 'n127.0.0.1',
  ].join('\n');
  assert.deepEqual(parseLocalPorts(input), []);
  assert.deepEqual(parseLocalPorts(''), []);
});
