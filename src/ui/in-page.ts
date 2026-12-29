import type { SpeedEngine } from '../core/engine';
import { type Language, createTranslate, pickLanguage } from '../core/i18n';
import { formatSpeed } from '../core/speed';
import type { Store } from '../core/store';
import type { PlatformAdapter } from '../platforms/adapter';
import { h } from './dom';
import { type Panel, createPanel } from './panel';
import { STYLES } from './styles';

/** An element whose content neither reads the site's styles nor leaks its own. */
export function createShadowHost(css: string): { host: HTMLElement; root: ShadowRoot } {
  const host = h('div', { 'data-upspeed': '' });
  host.style.cssText = css;
  const root = host.attachShadow({ mode: 'open' });
  root.append(h('style', {}, STYLES));
  return { host, root };
}

/**
 * Keeps the site's shortcuts and click handlers from reacting to input meant for us
 * (typing "1.5" must not seek the video). Typing, Enter and Tab still work because
 * only propagation is stopped, not the browser's default action.
 */
export function shieldInput(owns: (event: Event) => boolean, onEscape: () => boolean): void {
  for (const type of ['keydown', 'keypress', 'keyup']) {
    window.addEventListener(type, (event) => {
      if (!owns(event)) return;
      if (type === 'keydown' && (event as KeyboardEvent).key === 'Escape' && onEscape()) event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }
}

const POINTER_EVENTS = ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel', 'contextmenu'];

/** A small speed button in the player's control bar that opens the same panel as the popup. */
export function mountInPageControl(options: {
  adapter: PlatformAdapter;
  engine: SpeedEngine;
  store: Store;
  openManager: () => void;
}): void {
  const { adapter, engine, store } = options;
  const chipHost = createShadowHost('all:initial;display:inline-flex;align-items:center;height:100%;vertical-align:top;flex:none');
  const panelHost = createShadowHost('all:initial;position:absolute;right:12px;width:min(320px, calc(100% - 24px));z-index:2147483000;display:none');
  const chip = h('button', { class: 'us-chip', type: 'button', 'aria-expanded': 'false', onclick: (event: MouseEvent) => { openedByKeyboard = event.detail === 0; toggle(); } });
  chipHost.root.append(h('div', { class: 'us us-dark' }, chip));
  const popover = h('div', { class: 'us us-dark us-popover', role: 'dialog' });
  panelHost.root.append(popover);

  let open = false;
  let openedByKeyboard = false;
  let language: Language | null = null;
  let t = createTranslate('en');
  let panel: Panel | null = null;

  const owns = (event: Event) => {
    const path = event.composedPath();
    return path.includes(chipHost.host) || path.includes(panelHost.host);
  };
  for (const { host } of [chipHost, panelHost]) {
    for (const type of POINTER_EVENTS) host.addEventListener(type, (event) => event.stopPropagation());
  }
  const closeOnEscape = () => {
    if (!open) return false;
    toggle(false);
    // After using the mouse, the site's shortcuts should work again right away.
    if (openedByKeyboard) chip.focus();
    else adapter.getPlayer()?.focus();
    return true;
  };
  // The panel keeps every key to itself; the button only those that operate it.
  shieldInput((event) => {
    const path = event.composedPath();
    if (path.includes(panelHost.host)) return true;
    return path.includes(chipHost.host) && ['Enter', ' ', 'Tab', 'Escape'].includes((event as KeyboardEvent).key);
  }, closeOnEscape);
  // Focus can fall back to the page, e.g. when the button just used becomes disabled.
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (!document.activeElement || document.activeElement === document.body)) closeOnEscape();
  }, true);
  window.addEventListener('pointerdown', (event) => { if (open && !owns(event)) toggle(false); }, true);

  function toggle(next = !open): void {
    open = next;
    chip.setAttribute('aria-expanded', String(open));
    // A hidden field would keep swallowing keys that are meant for the site.
    if (!open) (panelHost.root.activeElement as HTMLElement | null)?.blur();
    panelHost.host.style.display = open ? 'block' : 'none';
    if (open) {
      place();
      render();
    }
  }

  function place(): void {
    const player = adapter.getPlayer();
    const bar = adapter.getControlBar();
    if (!player || !bar) return;
    const frame = player.getBoundingClientRect();
    const buttons = bar.getBoundingClientRect();
    // Next to the bar, on the side with more room: above a bar at the bottom, below one at the top.
    const above = buttons.top - frame.top >= frame.bottom - buttons.bottom;
    const offset = Math.max(12, (above ? frame.bottom - buttons.top : buttons.bottom - frame.top) + 12);
    panelHost.host.style.bottom = above ? `${offset}px` : 'auto';
    panelHost.host.style.top = above ? 'auto' : `${offset}px`;
    popover.style.maxHeight = `${Math.max(120, frame.height - offset - 12)}px`;
  }

  function render(): void {
    const next = pickLanguage(store.data.settings.language, navigator.language);
    if (next !== language || !panel) {
      language = next;
      t = createTranslate(next);
      panel = createPanel(t, {
        setSpeed: (rate, done, id) => void engine.setSpeed(rate, done, id),
        setPlatformDefault: () => void engine.setPlatformDefault(),
        setAutoRemember: (on, id) => void engine.setAutoRemember(on, id),
        forget: (id) => void engine.forget(id),
        openManager: () => { toggle(false); options.openManager(); },
      });
      popover.lang = next === 'zh' ? 'zh-CN' : 'en';
      popover.setAttribute('aria-label', t('appName'));
      popover.replaceChildren(panel.element);
    }
    const state = engine.state;
    chip.textContent = state.rate === null ? '–' : formatSpeed(state.rate);
    chip.dataset.own = String(state.source === 'creator');
    const label = t('openPanel', { speed: chip.textContent, source: t(`source_${state.source}`) });
    chip.title = label;
    chip.setAttribute('aria-label', label);
    if (open) panel.update(state);
  }

  /** Sites rebuild their players, so check regularly that the button is still there. */
  function attach(): void {
    const bar = adapter.getControlBar();
    const player = adapter.getPlayer();
    const wanted = store.data.settings.showInPage && engine.state.status !== 'idle';
    if (!wanted || !bar || !player) {
      if (open) toggle(false);
      chipHost.host.remove();
      panelHost.host.remove();
      return;
    }
    if (chipHost.host.parentNode !== bar) bar.prepend(chipHost.host);
    const height = adapter.getControlHeight();
    chipHost.host.style.height = height ? `${height}px` : '100%';
    if (panelHost.host.parentNode !== player) player.append(panelHost.host);
  }

  const update = () => {
    attach();
    render();
  };
  engine.subscribe(update);
  store.subscribe(update);
  document.addEventListener('fullscreenchange', () => { if (open) toggle(false); });
  setInterval(attach, 1000);
  update();
}
