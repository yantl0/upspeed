import { OPEN_MANAGER } from './messages';

// Content scripts cannot open extension pages themselves.
chrome.runtime.onMessage.addListener((message) => {
  if (message === OPEN_MANAGER) void chrome.runtime.openOptionsPage();
});
