'use client';

import { useSyncExternalStore } from 'react';

export const EXPLORER_SORT_KEY = 'shelldeck:fileSort';
export const EXPLORER_HIDDEN_KEY = 'shelldeck:showHidden';
const CHANGE_EVENT = 'shelldeck:explorer-preferences';

export function normalizeExplorerSort(value: unknown) {
  return value === 'name-desc' || value === 'newest' || value === 'oldest' ? value : 'name';
}

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

function setPreference(key: string, value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Shares persisted sorting and hidden-file preferences between panes and browser tabs. */
export function useExplorerPreferences() {
  const sort = useSyncExternalStore(subscribe,
    () => normalizeExplorerSort(localStorage.getItem(EXPLORER_SORT_KEY)), () => 'name');
  const showHidden = useSyncExternalStore(subscribe,
    () => localStorage.getItem(EXPLORER_HIDDEN_KEY) === 'true', () => false);

  return {
    sort,
    showHidden,
    setSort: (value: string) => setPreference(EXPLORER_SORT_KEY, normalizeExplorerSort(value)),
    toggleHidden: () => setPreference(EXPLORER_HIDDEN_KEY, String(!showHidden)),
  };
}
