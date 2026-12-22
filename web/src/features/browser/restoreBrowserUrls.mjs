/**
 * Restores URLs from matching local tabs when an older backup omits them.
 * @param {unknown} backupState Workspace state from MongoDB.
 * @param {unknown} localState State from the matching local workspace.
 * @returns {unknown} Workspace state with any recoverable URLs.
 */
export function restoreBrowserUrls(backupState, localState) {
  if (!hasTabs(backupState) || !hasTabs(localState)) return backupState;
  const urls = new Map(localState.tabs.map((tab) => [tab?.id, tab?.browserUrl]));
  return {
    ...backupState,
    tabs: backupState.tabs.map((tab) => {
      const localUrl = urls.get(tab.id);
      return tab.browserUrl === undefined && typeof localUrl === 'string' && localUrl
        ? { ...tab, browserUrl: localUrl }
        : tab;
    }),
  };
}

/** @param {unknown} state @returns {state is {tabs: {id: string, browserUrl?: string}[]}} */
function hasTabs(state) {
  return Boolean(state && typeof state === 'object' && 'tabs' in state && Array.isArray(state.tabs));
}
