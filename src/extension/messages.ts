import type { EngineState } from '../core/engine';

/** Popup <-> content script, over a port named PORT. */
export const PORT = 'upspeed:panel';

export type Command =
  | { type: 'setSpeed'; rate: number; done: boolean; creatorId: string | null }
  | { type: 'setPlatformDefault' }
  | { type: 'setAutoRemember'; on: boolean; creatorId: string | null }
  | { type: 'forget'; creatorId: string };

export type StateMessage = EngineState;

/** Content script -> service worker. */
export const OPEN_MANAGER = 'upspeed:open-manager';
