const path = require('path');

/**
 * Safely single-quotes a string for POSIX shell execution.
 * @param {string} value
 * @returns {string}
 */
function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/**
 * Checks whether sudo stderr indicates a missing or incorrect password.
 * @param {string} stderr
 * @returns {boolean}
 */
function isSudoPasswordError(stderr) {
  const msg = String(stderr || '').toLowerCase();
  return (
    msg.includes('a password is required') ||
    msg.includes('incorrect password') ||
    msg.includes('sorry, try again') ||
    msg.includes('no tty present') ||
    msg.includes('authentication failure')
  );
}

/**
 * Parses `ls -la` output for a directory into FileEntry objects.
 * @param {string} dir
 * @param {string} stdout
 * @returns {Array<{name: string, path: string, isDirectory: boolean, modifiedAt: number | null}>}
 */
function parseLsOutput(dir, stdout) {
  const entries = [];
  const lines = String(stdout || '').split(/\r?\n/);

  for (const line of lines) {
    if (!line || line.startsWith('total ')) continue;
    // Match standard `ls -la` columns: perms links owner group size month day time/year name
    const match = line.match(/^([dlcbps-])[\w@+.-]{9,}\s+\d+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+(.+)$/);
    if (!match) continue;

    const typeChar = match[1];
    let rawName = match[2];
    if (typeChar === 'l' && rawName.includes(' -> ')) {
      rawName = rawName.split(' -> ')[0];
    }
    if (rawName === '.' || rawName === '..') continue;

    entries.push({
      name: rawName,
      path: path.posix.join(dir, rawName),
      isDirectory: typeChar === 'd',
      modifiedAt: null,
    });
  }

  entries.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
  return entries;
}

module.exports = {
  shellQuote,
  isSudoPasswordError,
  parseLsOutput,
};
