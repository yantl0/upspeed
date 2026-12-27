import type { SpeedEngine } from './engine';

const POLL_MS = 500;

/** Connects the engine to the page's events. The timer covers sites that navigate silently. */
export function watchPage(engine: SpeedEngine): void {
  const on = (type: string, handler: (event: Event) => void, target: EventTarget = document) =>
    target.addEventListener(type, handler, { capture: true, passive: true });

  // Media events do not bubble, but they can be captured.
  for (const type of ['emptied', 'loadedmetadata', 'playing']) {
    on(type, (event) => (type === 'playing' ? engine.tick() : engine.onMediaLoad(event.target)));
  }
  on('ratechange', (event) => engine.onRateChange(event.target));

  for (const type of ['pointerdown', 'click', 'input', 'change', 'keydown']) {
    on(type, (event) => { if (event.isTrusted) engine.onInput(event); });
  }
  for (const type of ['pointerdown', 'keydown']) {
    on(type, (event) => { if (event.isTrusted) engine.onHoldStart(event); });
  }
  for (const type of ['pointerup', 'pointercancel', 'keyup']) on(type, () => engine.onHoldEnd());
  on('blur', (event) => { if (event.target === window) engine.onHoldEnd(); }, window);

  for (const type of ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated']) on(type, () => engine.tick());
  on('popstate', () => engine.tick(), window);

  setInterval(() => engine.tick(), POLL_MS);
  engine.tick();
}
