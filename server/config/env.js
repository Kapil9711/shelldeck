'use strict';

const crypto = require('crypto');

/**
 * Runtime configuration for ShellDeck server.
 * Binds strictly to 127.0.0.1 with a per-session auth token.
 */
function getConfig() {
  return {
    host: '127.0.0.1',
    port: Number(process.env.PORT) || 4312,
    token: process.env.SHELLDECK_TOKEN || crypto.randomBytes(24).toString('hex'),
  };
}

module.exports = { getConfig };
