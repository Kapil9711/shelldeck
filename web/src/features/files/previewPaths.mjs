/** Returns the parent folder of an absolute local or remote file path. */
export function previewDirectory(path) {
  const normalized = /^[a-z]:\\|^\\\\/i.test(path) ? path.replaceAll('\\', '/') : path;
  const boundary = normalized.lastIndexOf('/');
  if (boundary === -1) return '';
  if (boundary === 0 || /^[a-z]:$/i.test(normalized.slice(0, boundary))) {
    return normalized.slice(0, boundary + 1);
  }
  return normalized.slice(0, boundary);
}

/**
 * Checks whether a file is inside the explorer folder or one of its subfolders.
 * @param {string} path Absolute file path.
 * @param {string} folder Absolute explorer folder.
 * @returns {boolean} Whether the file is beneath the folder.
 */
export function isFileInExplorer(path, folder) {
  if (!folder) return true;
  const windows = /^[a-z]:[/\\]|^\\\\/i.test(folder);
  const normalize = (value) => windows ? value.replaceAll('\\', '/').toLowerCase() : value;
  return normalize(path).startsWith(normalize(folder).replace(/\/+$/, '') + '/');
}
