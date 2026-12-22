/**
 * Encodes Shift+Enter as CSI-u so terminal applications can distinguish it from Enter.
 * @param {KeyboardEvent} event Keyboard event from xterm.
 * @returns {string | undefined} The encoded key, or undefined to let xterm handle it.
 */
export function encodeShiftEnter(event) {
  if (event.type === 'keydown' && event.key === 'Enter' && event.shiftKey &&
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing) {
    return '\x1b[13;2u';
  }
  return undefined;
}
