/**
 * Lists browser URLs for a port row, with loopback compatibility for older local inventories.
 * @param {{port: number, protocol?: string, address?: string, url?: string | null, lanUrls?: string[]}} row Port record.
 * @param {boolean} local Whether the record came from the local port listing.
 * @returns {string[]} Copyable browser URLs, with LAN addresses first.
 */
export function portBrowserUrls({ port, protocol, address, url, lanUrls }, local) {
  if (url) return [...new Set([...(lanUrls ?? []), url])];
  if (local && url === undefined && !address && (!protocol || protocol === 'TCP') &&
      Number.isInteger(port) && port >= 1 && port <= 65535) {
    return [`http://127.0.0.1:${port}`];
  }
  return [];
}
