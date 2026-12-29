import { createTranslate } from '../core/i18n';
import type { FetchText } from '../core/links';
import { Store } from '../core/store';
import { h } from '../ui/dom';
import { mountManager } from '../ui/manager';
import { STYLES } from '../ui/styles';
import { chromeBackend } from './backend';

const fetchText: FetchText = async ({ url, post }) => {
  const response = await fetch(url, { ...(post && { method: 'POST', ...post }), credentials: 'omit', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};

async function main(): Promise<void> {
  document.head.append(h('style', {}, STYLES));
  const store = new Store(chromeBackend);
  await store.init();
  mountManager(document.body, {
    store,
    fetchText,
    onLanguage: (language) => {
      const t = createTranslate(language);
      document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
      document.title = `${t('appName')} · ${t('managerTitle')}`;
    },
  });
}

void main();
