import type { EngineState } from '../core/engine';

/** Popup <-> content script, over a port named PORT. */
export const PORT = 'upspeed:panel';

export type Command =
  | { type: 'setTemporary'; rate: number }
  | { type: 'clearTemporary' }
  | { type: 'remember'; creatorId: string }
  | { type: 'forget'; creatorId: string };

export type StateMessage = EngineState;

/** Content script -> service worker. */
export const OPEN_MANAGER = 'upspeed:open-manager';
