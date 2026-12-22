/**
 * Refreshes reachable expanded folders using the latest directory entries.
 * @template {{path: string, isDirectory: boolean}} Entry
 * @param {Entry[]} entries Latest root listing.
 * @param {Record<string, Entry[]>} expanded Cached listings for expanded folders.
 * @param {(path: string) => Promise<Entry[] | undefined>} listFolder Directory reader.
 * @param {AbortSignal} signal Cancellation for navigation and tab switches.
 * @returns {Promise<Record<string, Entry[]>>} Successfully refreshed expanded listings.
 */
export async function refreshExpandedFolders(entries, expanded, listFolder, signal) {
  const refreshed = {};
  const pending = entries.filter((entry) => entry.isDirectory && Object.hasOwn(expanded, entry.path));

  while (pending.length && !signal.aborted) {
    const folder = pending.pop();
    if (!folder || Object.hasOwn(refreshed, folder.path)) continue;
    const children = await listFolder(folder.path);
    if (!children || signal.aborted) continue;
    refreshed[folder.path] = children;
    for (const child of children) {
      if (child.isDirectory && Object.hasOwn(expanded, child.path)) pending.push(child);
    }
  }

  return refreshed;
}
