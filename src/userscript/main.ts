import { SpeedEngine } from '../core/engine';
import { createTranslate, pickLanguage } from '../core/i18n';
import type { FetchText } from '../core/links';
import { type KeyValueBackend, Store } from '../core/store';
import { tabMemory, watchPage } from '../core/watch';
import { createAdapter, platformOf } from '../platforms';
import { createPageAccess } from '../platforms/page-access';
import { h } from '../ui/dom';
import { createShadowHost, mountInPageControl, shieldInput } from '../ui/in-page';
import { mountManager } from '../ui/manager';

/** Other tabs can only watch keys they know, so every write also touches this one. */
const REVISION_KEY = 'upspeed:revision';

const gmBackend: KeyValueBackend = {
  getAll: async () => Object.fromEntries(GM_listValues().map((key) => [key, GM_getValue(key)])),
  set: async (entries) => {
    for (const [key, value] of Object.entries(entries)) GM_setValue(key, value);
    GM_setValue(REVISION_KEY, `${Date.now()}:${Math.random()}`);
  },
  remove: async (keys) => {
    for (const key of keys) GM_deleteValue(key);
    GM_setValue(REVISION_KEY, `${Date.now()}:${Math.random()}`);
  },
  onChange: (listener) => {
    GM_addValueChangeListener(REVISION_KEY, (_key, _old, _new, remote) => { if (remote) listener(); });
  },
};

const fetchText: FetchText = ({ url, post }) => new Promise((resolve, reject) => {
  const fail = () => reject(new Error('Request failed'));
  GM_xmlhttpRequest({
    method: post ? 'POST' : 'GET', url, headers: post?.headers, data: post?.body, anonymous: true, timeout: 15_000,
    onload: (response) => (response.status === 200 ? resolve(response.responseText) : fail()),
    onerror: fail, ontimeout: fail, onabort: fail,
  });
});

function createManagerOverlay(store: Store): () => void {
  const { host, root } = createShadowHost('all:initial');
  const content = h('div');
  const dialog = h('dialog', { class: 'us us-overlay' }, content);
  root.append(dialog);
  let unmount: (() => void) | null = null;

  const nested = () => root.querySelector<HTMLDialogElement>('dialog.us-dialog[open]');
  shieldInput((event) => event.composedPath().includes(host), () => {
    (nested() ?? dialog).close();
    return true;
  });
  for (const type of ['click', 'dblclick', 'mousedown', 'pointerdown', 'wheel', 'contextmenu']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', (event) => {
    if (event.target !== dialog) return;
    unmount?.();
    unmount = null;
    host.remove();
  });

  return () => {
    if (dialog.open) return;
    // Inside the fullscreen element nothing outside it is visible; the top layer still is.
    document.documentElement.append(host);
    unmount = mountManager(content, { store, fetchText, onClose: () => dialog.close() });
    dialog.showModal();
  };
}

async function main(): Promise<void> {
  const platform = platformOf(location.hostname);
  if (!platform) return;
  const store = new Store(gmBackend);
  await store.init();
  const adapter = createAdapter(platform, createPageAccess(platform, unsafeWindow));
  const engine = new SpeedEngine(adapter, store, Date.now, tabMemory);
  const openManager = createManagerOverlay(store);

  watchPage(engine);
  mountInPageControl({ adapter, engine, store, openManager });
  const t = createTranslate(pickLanguage(store.data.settings.language, navigator.language));
  GM_registerMenuCommand(t('manageRules'), openManager);
}

void main();
