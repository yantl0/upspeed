import type { PageBridge, PageFacts } from './adapter';

const REQUEST = 'upspeed:request';
const RESPONSE = 'upspeed:response';

type Request = { type: 'read' } | { type: 'setRate'; rate: number };

/** MAIN world side. DOM events are dispatched synchronously, so this behaves like a function call. */
export function serveBridge(access: PageBridge): void {
  document.addEventListener(REQUEST, (event) => {
    let result: unknown = null;
    try {
      const request = JSON.parse(String((event as CustomEvent).detail)) as Request;
      if (request.type === 'read') result = access.read();
      else if (request.type === 'setRate' && Number.isFinite(request.rate)) result = access.setRate(request.rate);
    } catch { /* answer null */ }
    document.dispatchEvent(new CustomEvent(RESPONSE, { detail: JSON.stringify(result) }));
  });
}

function call(request: Request): unknown {
  let result: unknown = null;
  const receive = (event: Event) => {
    try {
      result = JSON.parse(String((event as CustomEvent).detail));
    } catch { /* keep null */ }
  };
  document.addEventListener(RESPONSE, receive, { once: true });
  document.dispatchEvent(new CustomEvent(REQUEST, { detail: JSON.stringify(request) }));
  document.removeEventListener(RESPONSE, receive);
  return result;
}

/** Isolated world side. Returns null / false while the MAIN world script is not there yet. */
export const bridgeClient: PageBridge = {
  read() {
    const value = call({ type: 'read' }) as Partial<PageFacts> | null;
    if (!value || typeof value !== 'object') return null;
    return {
      videoId: String(value.videoId ?? ''),
      creatorId: String(value.creatorId ?? ''),
      creatorName: String(value.creatorName ?? ''),
      ...(value.creatorHandle && { creatorHandle: String(value.creatorHandle) }),
      live: value.live === true,
      ...(value.ad === true && { ad: true }),
    };
  },
  setRate: (rate) => call({ type: 'setRate', rate }) === true,
};
