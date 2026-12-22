'use strict';

const GEMINI_URL = 'https://gemini.google.com/';

/** Consumes Command+Shift+G so the renderer and native menu cannot handle the same press twice. */
function handleGeminiShortcut(event, input, toggle) {
  if (input.type !== 'keyDown' || !input.meta || input.control || input.alt ||
      !input.shift || input.key.toLowerCase() !== 'g') return;
  event.preventDefault();
  if (!input.isAutoRepeat) toggle();
}

/**
 * Toggles a lazily created desktop view while retaining its page and restoring workspace focus.
 * @param {object} options Host window, view factory, and workspace focus callback.
 * @returns {{toggle: Function, resize: Function, close: Function}} View lifecycle operations.
 */
function createGeminiOverlay({ window, createView, focusWorkspace }) {
  let view;
  let visible = false;

  function resize() {
    if (!visible) return;
    const [width, height] = window.getContentSize();
    view.setBounds({ x: 0, y: 0, width, height });
  }

  function toggle() {
    if (visible) {
      view.setVisible(false);
      visible = false;
      focusWorkspace();
      return;
    }
    if (!view) {
      view = createView();
      window.contentView.addChildView(view);
    }
    visible = true;
    resize();
    view.setVisible(true);
    view.webContents.focus();
  }

  function close() {
    if (!view) return;
    view.webContents.close();
    view = undefined;
    visible = false;
  }

  return { toggle, resize, close };
}

module.exports = { GEMINI_URL, createGeminiOverlay, handleGeminiShortcut };
