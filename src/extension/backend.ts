import type { KeyValueBackend } from '../core/store';

export const chromeBackend: KeyValueBackend = {
  getAll: () => chrome.storage.local.get(null),
  set: (entries) => chrome.storage.local.set(entries),
  remove: (keys) => chrome.storage.local.remove(keys),
  onChange: (listener) => chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') listener();
  }),
};
