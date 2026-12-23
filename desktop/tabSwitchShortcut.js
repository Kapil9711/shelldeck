'use strict';

/**
 * Intercepts Ctrl+Tab (next) and Ctrl+Q (previous) in Electron's before-input-event
 * so tab switching works even when focus is inside a cross-origin iframe.
 * @param {{preventDefault: Function}} event Electron input event.
 * @param {{type?: string, control?: boolean, meta?: boolean, alt?: boolean, shift?: boolean, key?: string, isAutoRepeat?: boolean}} input Input descriptor.
 * @param {(direction: 'next' | 'prev') => void} onSwitch Callback invoked with the target direction.
 */
function handleTabSwitchShortcut(event, input, onSwitch) {
  if (input.type !== 'keyDown' || !input.control || input.meta || input.alt || input.shift) return;
  const key = (input.key || '').toLowerCase();
  if (input.key === 'Tab') {
    event.preventDefault();
    if (!input.isAutoRepeat) onSwitch('next');
  } else if (key === 'q') {
    event.preventDefault();
    if (!input.isAutoRepeat) onSwitch('prev');
  }
}

module.exports = { handleTabSwitchShortcut };
