/**
 * Reorders an array of open file tabs by moving the item with `draggedPath`
 * to the position of `targetPath`. Returns the original array if either path
 * is missing or they are identical.
 * @param {Array<{path: string}>} files Current ordered list of open files.
 * @param {string} draggedPath Path of the tab being dragged.
 * @param {string} targetPath Path of the tab being dropped onto.
 * @returns {Array<{path: string}>}
 */
export function reorderOpenFiles(files, draggedPath, targetPath) {
  if (!Array.isArray(files) || !draggedPath || !targetPath || draggedPath === targetPath) {
    return files;
  }
  const fromIndex = files.findIndex((file) => file.path === draggedPath);
  const toIndex = files.findIndex((file) => file.path === targetPath);
  if (fromIndex === -1 || toIndex === -1) return files;
  const next = files.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
