declare const unsafeWindow: Window;
declare function GM_getValue(key: string): unknown;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_deleteValue(key: string): void;
declare function GM_listValues(): string[];
declare function GM_addValueChangeListener(
  key: string, listener: (key: string, oldValue: unknown, newValue: unknown, remote: boolean) => void,
): unknown;
declare function GM_registerMenuCommand(name: string, run: () => void): unknown;
declare function GM_xmlhttpRequest(details: {
  method: 'GET' | 'POST'; url: string; headers?: Record<string, string> | undefined; data?: string | undefined; anonymous?: boolean; timeout?: number;
  onload(response: { status: number; responseText: string }): void;
  onerror(): void; ontimeout(): void; onabort(): void;
}): unknown;
