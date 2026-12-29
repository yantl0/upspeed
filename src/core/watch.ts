import type { BaselineMemory, SpeedEngine } from './engine';
import { parseSpeed } from './speed';

const POLL_MS = 500;
const BASELINE_KEY = 'upspeed:baseline';

/** Per tab, like the speed YouTube remembers. */
export const tabMemory: BaselineMemory = {
  read() {
    try {
      const text = sessionStorage.getItem(BASELINE_KEY);
      return text === null ? null : parseSpeed(Number(text));
    } catch {
      return null; // storage can be blocked by the browser's settings
    }
  },
  write(rate) {
    try {
      if (rate === null) sessionStorage.removeItem(BASELINE_KEY);
      else sessionStorage.setItem(BASELINE_KEY, String(rate));
    } catch { /* only a convenience */ }
  },
};

/** Our panel sits inside the player; using it is neither the site's control nor a long press. */
const isOurs = (event: Event): boolean =>
  event.target instanceof Element && event.target.hasAttribute('data-upspeed');

/** Shortcuts do nothing while typing, so "<" in a comment must not count as one. */
const isTyping = (event: Event): boolean => {
  if (!(event instanceof KeyboardEvent)) return false;
  const target = event.composedPath()[0];
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input:not([type=range]), textarea, select'));
};

/** Connects the engine to the page's events. The timer covers sites that navigate silently. */
export function watchPage(engine: SpeedEngine): void {
  const on = (type: string, handler: (event: Event) => void, target: EventTarget = document) =>
    target.addEventListener(type, handler, { capture: true, passive: true });

  // Media events do not bubble, but they can be captured.
  for (const type of ['emptied', 'loadedmetadata', 'playing']) {
    on(type, (event) => (type === 'playing' ? engine.tick() : engine.onMediaLoad(event.target, type === 'emptied')));
  }
  on('ratechange', (event) => engine.onRateChange(event.target));

  // On window, because it comes first: YouTube handles its shortcuts on document and stops the event there.
  const onWindow = (types: string[], handler: (event: Event) => void) => {
    for (const type of types) on(type, (event) => {
      if (event.isTrusted) handler(event);
    }, window);
  };
  onWindow(['pointerdown', 'click', 'input', 'change', 'keydown'], (event) => { if (!isOurs(event) && !isTyping(event)) engine.onInput(event); });
  onWindow(['pointerdown', 'keydown'], (event) => { if (!isOurs(event) && !isTyping(event)) engine.onHoldStart(event); });
  onWindow(['pointerup', 'pointercancel', 'keyup'], () => engine.onHoldEnd());
  on('blur', (event) => { if (event.target === window) engine.onHoldEnd(); }, window);

  for (const type of ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated']) on(type, () => engine.tick());
  on('pagehide', () => engine.flush(), window);
  on('popstate', () => engine.tick(), window);

  setInterval(() => engine.tick(), POLL_MS);
  engine.tick();
}
