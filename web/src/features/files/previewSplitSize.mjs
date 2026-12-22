export const PREVIEW_DIVIDER_SIZE = 8;

/**
 * Bounds the explorer size while reserving space for the divider and editor.
 * @param {number} extent Available width or height in pixels.
 * @param {boolean} stacked Whether the explorer sits above the editor.
 * @returns {{min: number, max: number}} Allowed explorer sizes.
 */
export function previewSplitLimits(extent, stacked) {
  const minimumExplorer = stacked ? 88 : 160;
  const minimumEditor = stacked ? 100 : 245;
  const max = Math.max(0, Math.floor(extent) - minimumEditor - PREVIEW_DIVIDER_SIZE);
  return { min: Math.min(minimumExplorer, max), max };
}
