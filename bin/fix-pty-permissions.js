'use strict';

const fs = require('node:fs');
const path = require('node:path');

if (process.platform === 'darwin') {
  const ptyRoot = path.dirname(require.resolve('node-pty/package.json'));
  const helper = path.join(ptyRoot, 'prebuilds', `darwin-${process.arch}`, 'spawn-helper');
  // node-pty 1.1.0 ships macOS prebuilds with a non-executable spawn helper.
  const stat = fs.statSync(helper, { throwIfNoEntry: false });
  if (stat?.isFile() && (stat.mode & 0o111) !== 0o111) {
    fs.chmodSync(helper, (stat.mode & 0o777) | 0o111);
  }
}
