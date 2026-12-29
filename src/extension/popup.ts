import type { EngineState } from '../core/engine';
import { createTranslate, pickLanguage } from '../core/i18n';
import { Store } from '../core/store';
import { platformOf } from '../platforms';
import { h, icon } from '../ui/dom';
import { type Panel, createPanel } from '../ui/panel';
import { STYLES } from '../ui/styles';
import { chromeBackend } from './backend';
import { type Command, PORT } from './messages';

async function main(): Promise<void> {
  document.head.append(h('style', {}, STYLES));
  const store = new Store(chromeBackend);
  await store.init();
  const language = pickLanguage(store.data.settings.language, navigator.language);
  const t = createTranslate(language);
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  document.title = t('appName');

  const openManager = () => {
    void chrome.runtime.openOptionsPage();
    window.close();
  };
  const showEmpty = (tab?: chrome.tabs.Tab, reload = false) => {
    document.body.replaceChildren(h('div', { class: 'us-empty' },
      icon(reload ? 'reload' : 'video'),
      h('h2', {}, t(reload ? 'reloadTitle' : 'emptyTitle')),
      h('p', { class: 'us-small us-muted' }, t(reload ? 'reloadBody' : 'emptyBody')),
      reload && h('button', {
        class: 'us-btn us-primary', type: 'button',
        onclick: () => { void chrome.tabs.reload(tab!.id!); window.close(); },
      }, t('reload')),
      h('button', { class: `us-btn${reload ? ' us-plain' : ''}`, type: 'button', onclick: openManager }, icon('list'), t('manageRules'))));
  };

  // The URL is only visible for the two sites we have host access to; that is all we need.
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  if (!tab?.id || !url || !platformOf(url.hostname)) return showEmpty();

  const port = chrome.tabs.connect(tab.id, { name: PORT, frameId: 0 });
  let panel: Panel | null = null;
  const send = (command: Command) => port.postMessage(command);
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError; // "Receiving end does not exist" is an expected answer
    // On Bilibili the content script only runs on player pages, so its absence elsewhere is normal.
    const isPlayerPage = url.hostname === 'www.youtube.com' || /^\/(video|list)\//.test(url.pathname);
    showEmpty(tab, isPlayerPage);
  });
  port.onMessage.addListener((state: EngineState) => {
    if (state.status === 'idle') {
      panel = null;
      return showEmpty();
    }
    if (!panel) {
      panel = createPanel(t, {
        setSpeed: (rate, done, creatorId) => send({ type: 'setSpeed', rate, done, creatorId }),
        setPlatformDefault: () => send({ type: 'setPlatformDefault' }),
        setAutoRemember: (on, creatorId) => send({ type: 'setAutoRemember', on, creatorId }),
        forget: (creatorId) => send({ type: 'forget', creatorId }),
        openManager,
      });
      document.body.replaceChildren(panel.element);
    }
    panel.update(state);
  });
}

void main();
