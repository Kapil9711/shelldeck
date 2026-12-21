'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { shellQuote, isSudoPasswordError, parseLsOutput } = require('../server/features/ssh/sshSudoHelpers');

test('shellQuote safely escapes single quotes and spaces', () => {
  assert.equal(shellQuote('/etc/nginx/nginx.conf'), "'/etc/nginx/nginx.conf'");
  assert.equal(shellQuote("it's a file"), "'it'\\''s a file'");
  assert.equal(shellQuote(''), "''");
});

test('isSudoPasswordError detects password-required and auth-failure messages', () => {
  assert.equal(isSudoPasswordError('sudo: a password is required'), true);
  assert.equal(isSudoPasswordError('Sorry, try again.'), true);
  assert.equal(isSudoPasswordError('sudo: no tty present and no askpass program specified'), true);
  assert.equal(isSudoPasswordError('Permission denied'), false);
  assert.equal(isSudoPasswordError(''), false);
});

test('parseLsOutput parses directories, files, symlinks, and skips . and ..', () => {
  const sample = [
    'total 16',
    'drwxr-xr-x 2 root root 4096 Dec 21 10:00 .',
    'drwxr-xr-x 3 root root 4096 Dec 21 09:00 ..',
    '-rw-r--r-- 1 root root  123 Dec 21 10:05 config.yml',
    'drwxr-x--- 2 root root 4096 Dec 21 10:01 secrets',
    'lrwxrwxrwx 1 root root   10 Dec 21 10:02 current -> /var/www/v1',
  ].join('\n');

  const entries = parseLsOutput('/etc/app', sample);
  assert.equal(entries.length, 3);
  assert.deepEqual(entries[0], { name: 'secrets', path: '/etc/app/secrets', isDirectory: true, modifiedAt: null });
  assert.deepEqual(entries[1], { name: 'config.yml', path: '/etc/app/config.yml', isDirectory: false, modifiedAt: null });
  assert.deepEqual(entries[2], { name: 'current', path: '/etc/app/current', isDirectory: false, modifiedAt: null });
});
