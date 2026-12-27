import type { Language, MessageKey, Translate } from '../core/i18n';
import { createTranslate, pickLanguage } from '../core/i18n';
import { type FetchText, resolveLink } from '../core/links';
import {
  type Defaults, type LanguageSetting, type PlatformId, type Rule, PLATFORMS, cleanName, creatorKey, creatorUrl,
} from '../core/model';
import { formatSpeed, parseSpeedText, roundSpeed } from '../core/speed';
import type { Store } from '../core/store';
import { MAX_IMPORT_BYTES, type ImportPreview, exportJson, parseImport } from '../core/transfer';
import { h, icon, logo } from './dom';

export interface ManagerOptions {
  store: Store;
  fetchText: FetchText;
  /** Adds a close button; used when the manager is an overlay inside a page. */
  onClose?: () => void;
  onLanguage?: (language: Language) => void;
}

const LINK_ERRORS = {
  unsupported: 'addUnsupported',
  'short-link': 'addShortLink',
  'lookup-failed': 'addLookupFailed',
} as const satisfies Record<string, MessageKey>;

const TOAST_MS = 8000;
const MAX_SKIPPED_SHOWN = 5;

/** The page that lists and edits all rules. Returns a function that disconnects it. */
export function mountManager(root: HTMLElement, options: ManagerOptions): () => void {
  const { store } = options;
  const filter = { text: '', platform: 'all' as PlatformId | 'all' };
  let editing: string | null = null;
  let language: Language | null = null;
  let t: Translate = createTranslate('en');
  let refresh = () => {};
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  const toastHost = h('div', { role: 'status' });
  const displayName = (rule: Pick<Rule, 'name'>) => rule.name || t('unnamed');

  function toast(text: string, action?: { label: string; run: () => void }): void {
    clearTimeout(toastTimer);
    toastHost.replaceChildren(h('div', { class: 'us-toast' },
      h('span', {}, text),
      action && h('button', { class: 'us-btn', type: 'button', onclick: () => { toastHost.replaceChildren(); action.run(); } }, action.label)));
    toastTimer = setTimeout(() => toastHost.replaceChildren(), TOAST_MS);
  }

  /** Runs a write and reports failure instead of pretending it worked. */
  function run(task: Promise<unknown>, done?: () => void): void {
    task.then(done, () => toast(t('storageError')));
  }

  // ---------- Add ----------

  function addCard(): HTMLElement {
    const link = h('input', { class: 'us-field', type: 'text', placeholder: t('addPlaceholder'), autocomplete: 'off', spellcheck: false, required: true });
    const speed = h('input', { class: 'us-field us-num', type: 'text', inputMode: 'decimal', value: '1.5', autocomplete: 'off', required: true });
    const submit = h('button', { class: 'us-btn us-primary', type: 'submit' }, t('add'));
    const message = h('p', { class: 'us-message', role: 'status', hidden: true });
    const say = (text: string, error?: HTMLInputElement) => {
      message.textContent = text;
      message.hidden = !text;
      message.dataset.kind = error ? 'error' : 'info';
      for (const field of [link, speed]) field.toggleAttribute('aria-invalid', false);
      error?.setAttribute('aria-invalid', 'true');
      error?.focus();
    };
    const onsubmit = async (event: Event) => {
      event.preventDefault();
      const value = parseSpeedText(speed.value);
      if (value === null) return say(t('invalidSpeed'), speed);
      submit.disabled = true;
      say(t('adding'));
      try {
        const outcome = await resolveLink(link.value, options.fetchText);
        if (!outcome.ok) return say(t(LINK_ERRORS[outcome.reason]), link);
        const known = store.getRule(outcome.creator);
        const creator = { ...outcome.creator, name: outcome.creator.name || known?.name || '' };
        await store.saveRule(creator, value);
        say(t('added', { name: creator.name || creator.id, speed: formatSpeed(value) }));
        link.value = '';
      } catch {
        say(t('storageError'), link);
      } finally {
        submit.disabled = false;
      }
    };
    return h('section', { class: 'us-card us-add' },
      h('h2', { class: 'us-sr' }, t('addTitle')),
      h('form', { class: 'us-form', noValidate: false, onsubmit },
        h('label', { class: 'us-label' }, t('addLink'), link),
        h('label', { class: 'us-label' }, t('speed'), speed),
        submit),
      message);
  }

  // ---------- List ----------

  function listCard(): HTMLElement {
    const search = h('input', {
      class: 'us-field', type: 'search', value: filter.text, placeholder: t('searchPlaceholder'), 'aria-label': t('searchPlaceholder'),
      oninput: () => { filter.text = search.value; refresh(); },
    });
    const segments = (['all', ...PLATFORMS] as const).map((value) => ({
      value,
      button: h('button', { type: 'button', onclick: () => { filter.platform = value; refresh(); } }, t(value)),
    }));
    const count = h('div', { class: 'us-count us-num', role: 'status' });
    const list = h('ul', { class: 'us-list', 'aria-label': t('managerTitle') });
    const nothing = h('div', { class: 'us-nothing' });
    const dates = new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en', { year: 'numeric', month: 'short', day: 'numeric' });

    refresh = () => {
      const all = [...store.data.rules.values()];
      const needle = filter.text.trim().toLocaleLowerCase();
      const shown = all
        .filter((rule) => filter.platform === 'all' || rule.platform === filter.platform)
        .filter((rule) => !needle || rule.name.toLocaleLowerCase().includes(needle) || rule.id.toLowerCase().includes(needle))
        .sort((a, b) => b.updatedAt - a.updatedAt || creatorKey(a).localeCompare(creatorKey(b)));

      for (const { value, button } of segments) button.setAttribute('aria-pressed', String(filter.platform === value));
      count.hidden = all.length === 0;
      count.textContent = shown.length !== all.length
        ? t('ruleCountFiltered', { shown: shown.length, count: all.length })
        : t(all.length === 1 ? 'ruleCountOne' : 'ruleCount', { count: all.length });

      // Keep the row being edited: rebuilding it would throw away what was typed.
      const open = editing ? list.querySelector<HTMLElement>('[data-editing]') : null;
      list.replaceChildren(...shown.map((rule) => {
        const key = creatorKey(rule);
        if (key !== editing) return ruleRow(rule, dates);
        return open?.dataset.editing === key ? open : editRow(rule);
      }));
      nothing.hidden = shown.length > 0;
      nothing.replaceChildren(...(all.length
        ? [h('p', { class: 'us-muted' }, t('noMatches'))]
        : [h('h2', {}, t('noRulesTitle')), h('p', { class: 'us-muted' }, t('noRulesBody'))]));
    };

    return h('section', { class: 'us-card' },
      h('div', { class: 'us-toolbar' },
        h('div', { class: 'us-search' }, icon('search'), search),
        h('div', { class: 'us-segments', role: 'group', 'aria-label': t('filterLabel') }, ...segments.map(({ button }) => button))),
      count, list, nothing);
  }

  const focusRow = (key: string, selector: string) =>
    root.querySelector<HTMLElement>(`[data-key="${key}"] ${selector}`)?.focus();

  function ruleRow(rule: Rule, dates: Intl.DateTimeFormat): HTMLElement {
    const key = creatorKey(rule);
    const name = displayName(rule);
    return h('li', { class: 'us-rule', 'data-key': key },
      h('div', { style: 'min-width:0' },
        h('a', {
          class: 'us-rule-name us-ellipsis', href: creatorUrl(rule), target: '_blank', rel: 'noopener noreferrer',
          title: t('openCreatorPage', { name }),
        }, name),
        h('div', { class: 'us-small us-muted us-ellipsis' }, `${t(rule.platform)} · ${rule.id}`)),
      h('div', { class: 'us-rule-speed us-num' }, formatSpeed(rule.speed)),
      h('div', { class: 'us-rule-date us-small us-muted us-num' }, rule.updatedAt ? dates.format(rule.updatedAt) : ''),
      h('div', { class: 'us-rule-actions' },
        h('button', {
          class: 'us-btn us-plain us-iconbtn us-edit', type: 'button', title: t('edit'), 'aria-label': t('editRule', { name }),
          onclick: () => { editing = key; refresh(); focusRow(key, '.us-num'); },
        }, icon('edit')),
        h('button', {
          class: 'us-btn us-plain us-iconbtn', type: 'button', title: t('delete'), 'aria-label': t('deleteRule', { name }),
          onclick: () => run(store.removeRule(rule), () =>
            toast(t('deleted', { name }), { label: t('undo'), run: () => run(store.putRule(rule)) })),
        }, icon('trash'))));
  }

  function editRow(rule: Rule): HTMLElement {
    const key = creatorKey(rule);
    const name = h('input', { class: 'us-field', type: 'text', value: rule.name, maxLength: 200, autocomplete: 'off' });
    const speed = h('input', { class: 'us-field us-num', type: 'text', inputMode: 'decimal', value: String(rule.speed), autocomplete: 'off' });
    const finish = () => { editing = null; refresh(); focusRow(key, '.us-edit'); };
    return h('li', { 'data-key': key, 'data-editing': key },
      h('form', {
        class: 'us-rule-edit', 'aria-label': t('editRule', { name: displayName(rule) }),
        onsubmit: (event: Event) => {
          event.preventDefault();
          const value = parseSpeedText(speed.value);
          if (value === null) {
            speed.setAttribute('aria-invalid', 'true');
            speed.focus();
            return toast(t('invalidSpeed'));
          }
          run(store.saveRule({ platform: rule.platform, id: rule.id, name: cleanName(name.value) }, value), finish);
        },
      },
      h('label', { class: 'us-label' }, t('name'), name),
      h('label', { class: 'us-label' }, t('speed'), speed),
      h('button', { class: 'us-btn us-primary', type: 'submit' }, t('save')),
      h('button', { class: 'us-btn', type: 'button', onclick: finish }, t('cancel'))));
  }

  // ---------- Defaults and preferences ----------

  function defaultsCard(): HTMLElement {
    const row = (key: keyof Defaults, label: string) => {
      const value = store.data.defaults[key];
      const input = h('input', {
        class: 'us-field us-num', type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: t('notSet'),
        value: value === null ? '' : String(value), 'data-default': key,
        onchange: () => {
          const text = input.value.trim();
          const speed = text ? parseSpeedText(text) : null;
          const invalid = !!text && speed === null;
          if (invalid) {
            input.setAttribute('aria-invalid', 'true');
            return toast(t('invalidSpeed'));
          }
          input.removeAttribute('aria-invalid');
          run(store.setDefaults({ ...store.data.defaults, [key]: speed }));
        },
      });
      return h('label', { class: 'us-setting' }, h('span', {}, label), input);
    };
    return h('section', { class: 'us-card' },
      h('h2', {}, t('defaultsTitle')),
      h('p', { class: 'us-small us-muted' }, t('defaultsHelp')),
      row('global', t('globalDefault')), row('youtube', t('youtube')), row('bilibili', t('bilibili')));
  }

  function preferencesCard(): HTMLElement {
    const toggle = (key: 'autoRemember' | 'showInPage', help?: MessageKey) => {
      const input = h('input', {
        type: 'checkbox', class: 'us-switch', role: 'switch', checked: store.data.settings[key], 'data-setting': key,
        onchange: () => run(store.setSettings({ [key]: input.checked })),
      });
      return h('label', { class: 'us-setting' }, h('span', {}, t(key)), input,
        help && h('span', { class: 'us-small us-muted us-setting-help' }, t(help)));
    };
    const select = h('select', {
      class: 'us-field',
      onchange: () => run(store.setSettings({ language: select.value as LanguageSetting })),
    },
    h('option', { value: 'auto' }, t('languageAuto')),
    h('option', { value: 'zh' }, '简体中文'),
    h('option', { value: 'en' }, 'English'));
    select.value = store.data.settings.language;
    return h('section', { class: 'us-card' },
      h('h2', {}, t('preferencesTitle')),
      toggle('autoRemember', 'autoRememberHelp'),
      toggle('showInPage'),
      h('label', { class: 'us-setting' }, h('span', {}, t('language')), select));
  }

  // ---------- Import and export ----------

  function dataCard(): HTMLElement {
    const file = h('input', {
      type: 'file', accept: '.json,application/json', hidden: true,
      onchange: async () => {
        const chosen = file.files?.[0];
        file.value = '';
        if (!chosen) return;
        if (chosen.size > MAX_IMPORT_BYTES) return toast(t('import_too-large'));
        const result = parseImport(await chosen.text());
        if (!result.ok) return toast(t(`import_${result.problem}`));
        openImport(chosen.name, result.preview);
      },
    });
    const download = () => {
      const url = URL.createObjectURL(new Blob([exportJson(store.data)], { type: 'application/json' }));
      h('a', { href: url, download: `upspeed-rules-${new Date().toISOString().slice(0, 10)}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
    return h('section', { class: 'us-card' },
      h('h2', {}, t('dataTitle')),
      h('p', { class: 'us-small us-muted' }, t('dataHelp')),
      h('div', { class: 'us-buttons' },
        h('button', { class: 'us-btn', type: 'button', onclick: download }, t('exportButton')),
        h('button', { class: 'us-btn', type: 'button', onclick: () => file.click() }, t('importButton')),
        file));
  }

  function openImport(fileName: string, preview: ImportPreview): void {
    const { rules, defaults, skipped } = preview;
    const defaultLabels: Record<keyof Defaults, string> = { global: t('globalDefault'), youtube: t('youtube'), bilibili: t('bilibili') };
    const defaultList = (Object.keys(defaultLabels) as (keyof Defaults)[])
      .filter((key) => defaults[key] !== null)
      .map((key) => `${defaultLabels[key]} ${formatSpeed(defaults[key]!)}`);
    const overlap = rules.filter((rule) => store.getRule(rule)).length;
    const usable = rules.length > 0 || defaultList.length > 0;

    const dialog = h('dialog', { class: 'us-dialog', 'aria-label': t('importTitle') });
    const choose = (mode: 'merge' | 'replace') => run(store.importRules(rules, defaults, mode), () => {
      dialog.close();
      toast(t('importDone', { count: rules.length }));
    });
    const choice = (mode: 'merge' | 'replace', title: string, help: string) =>
      h('button', { type: 'button', class: `us-choice${mode === 'replace' ? ' us-choice-danger' : ''}`, 'data-mode': mode, onclick: () => choose(mode) },
        h('b', {}, title), h('span', { class: 'us-small us-muted' }, help));

    dialog.append(h('div', { class: 'us-dialog-body' },
      h('h2', {}, t('importTitle')),
      preview.format === 'legacy' && h('p', { class: 'us-small us-muted' }, t('importLegacy')),
      h('p', { style: 'overflow-wrap:anywhere' }, t('importFound', { count: rules.length, file: fileName })),
      overlap > 0 && h('p', {}, t('importOverlap', { count: overlap })),
      defaultList.length > 0 && h('p', {}, t('importDefaults', { defaults: defaultList.join(language === 'zh' ? '，' : ', ') })),
      skipped.length > 0 && h('p', {}, t('importSkipped', { count: skipped.length })),
      skipped.length > 0 && h('ul', { class: 'us-skipped' },
        ...skipped.slice(0, MAX_SKIPPED_SHOWN).map((entry) => h('li', {}, `${entry.label} – ${t(`problem_${entry.problem}`)}`)),
        skipped.length > MAX_SKIPPED_SHOWN && h('li', {}, t('importMore', { count: skipped.length - MAX_SKIPPED_SHOWN }))),
      ...(usable ? [
        h('h2', {}, t('importChoose')),
        choice('merge', t('importMerge'), t('importMergeHelp')),
        choice('replace', t('importReplace'), t('importReplaceHelp', { count: store.data.rules.size })),
      ] : [h('p', {}, t('importNothing'))]),
      h('div', { class: 'us-dialog-foot' }, h('button', { class: 'us-btn', type: 'button', onclick: () => dialog.close() }, t('cancel')))));
    dialog.addEventListener('close', () => dialog.remove());
    root.append(dialog);
    dialog.showModal();
  }

  // ---------- Page ----------

  function build(): void {
    root.replaceChildren(
      h('div', { class: 'us-page', lang: language === 'zh' ? 'zh-CN' : 'en' },
        h('header', { class: 'us-page-head' }, logo(), h('h1', {}, `${t('appName')} · ${t('managerTitle')}`),
          options.onClose && h('button', { class: 'us-btn us-plain us-iconbtn', type: 'button', title: t('close'), 'aria-label': t('close'), onclick: options.onClose }, icon('close'))),
        h('div', { class: 'us-columns' },
          h('main', {}, addCard(), listCard()),
          h('div', { class: 'us-side' }, defaultsCard(), preferencesCard(), dataCard()))),
      toastHost);
    refresh();
  }

  /** Reflects changes made elsewhere without touching a field that is being edited. */
  function syncFields(): void {
    const active = (root.getRootNode() as Document | ShadowRoot).activeElement;
    for (const input of root.querySelectorAll<HTMLInputElement>('[data-default]')) {
      const value = store.data.defaults[input.dataset.default as keyof Defaults];
      if (input !== active) input.value = value === null ? '' : String(roundSpeed(value));
    }
    for (const input of root.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      input.checked = store.data.settings[input.dataset.setting as 'autoRemember' | 'showInPage'];
    }
  }

  function update(): void {
    const next = pickLanguage(store.data.settings.language, navigator.language);
    if (next !== language) {
      language = next;
      t = createTranslate(next);
      options.onLanguage?.(next);
      build();
    } else {
      refresh();
      syncFields();
    }
  }

  root.classList.add('us', 'us-manager');
  const unsubscribe = store.subscribe(update);
  update();
  return () => {
    unsubscribe();
    clearTimeout(toastTimer);
  };
}
