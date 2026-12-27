import { createTranslate } from '../core/i18n';
import { Store } from '../core/store';
import { h } from '../ui/dom';
import { mountManager } from '../ui/manager';
import { STYLES } from '../ui/styles';
import { chromeBackend } from './backend';

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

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
