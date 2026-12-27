/** One stylesheet for the popup, the manager and the in-page control. */
export const STYLES = `
.us, .us *, .us *::before, .us *::after { box-sizing: border-box; }
.us {
  color-scheme: light dark;
  --bg: light-dark(#f6f7f7, #141617);
  --surface: light-dark(#ffffff, #1d2021);
  --sunken: light-dark(#eef0f0, #282c2d);
  --hover: light-dark(#e3e7e7, #343939);
  --line: light-dark(#dde1e1, #343939);
  --field-line: light-dark(#8b9494, #6d7777);
  --text: light-dark(#1a1f1f, #eceeee);
  --muted: light-dark(#5a6464, #a3adad);
  --accent: light-dark(#0b6b63, #5fd3c4);
  --accent-hover: light-dark(#095650, #83e0d4);
  --on-accent: light-dark(#ffffff, #0c2421);
  --accent-soft: light-dark(#dff0ee, #1d3936);
  --danger: light-dark(#b3261e, #ff9d94);
  --danger-soft: light-dark(#fbe9e7, #43211e);
  --shadow: 0 8px 28px light-dark(rgb(0 0 0 / .16), rgb(0 0 0 / .5));
  color: var(--text);
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  text-align: left;
  -webkit-font-smoothing: antialiased;
}
.us.us-dark { color-scheme: dark; }
.us [hidden] { display: none !important; }
.us h1, .us h2, .us h3, .us p { margin: 0; }
.us h1 { font-size: 20px; font-weight: 650; line-height: 1.3; }
.us h2 { font-size: 15px; font-weight: 600; }
.us-muted { color: var(--muted); }
.us-small { font-size: 12.5px; }
.us-num { font-variant-numeric: tabular-nums; }
.us-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.us-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.us-icon { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.us-logo { width: 24px; height: 24px; flex: none; }
.us-logo-bg { fill: #0b6b63; }
.us-logo-line { fill: none; stroke: #fff; stroke-width: 13; stroke-linecap: round; stroke-linejoin: round; }
.us-logo-soft { stroke-opacity: .55; }

.us button, .us input, .us select { font: inherit; color: inherit; margin: 0; }
.us :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.us-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 36px; padding: 6px 14px; border: 0; border-radius: 8px;
  background: var(--sunken); font-weight: 550 !important; cursor: pointer; text-decoration: none; white-space: nowrap;
}
.us-btn:hover:not(:disabled) { background: var(--hover); }
.us-btn:disabled { opacity: .5; cursor: default; }
.us .us-primary { background: var(--accent); color: var(--on-accent); }
.us .us-primary:hover:not(:disabled) { background: var(--accent-hover); }
.us .us-danger { background: var(--danger-soft); color: var(--danger); }
.us .us-plain { background: none; }
.us .us-plain:hover:not(:disabled) { background: var(--sunken); }
.us .us-iconbtn { width: 36px; padding: 0; }
.us-field {
  min-height: 36px; padding: 6px 10px; border: 1px solid var(--field-line); border-radius: 8px;
  background: var(--surface); width: 100%; min-width: 0;
}
.us-field::placeholder { color: var(--muted); opacity: 1; }
.us-field[aria-invalid="true"] { border-color: var(--danger); }
.us-field:focus-visible { outline-offset: 0; }

/* ---------- Panel ---------- */
.us-panel { width: 320px; background: var(--surface); padding: 14px 16px 12px; display: flex; flex-direction: column; gap: 14px; }
.us-panel-head { display: flex; align-items: center; gap: 10px; min-width: 0; }
.us-panel-title { flex: 1; min-width: 0; }
.us-panel-name { font-size: 15px; font-weight: 600; }
.us-speed { display: grid; grid-template-columns: 36px 1fr 36px; align-items: center; gap: 8px; }
.us-speed-mid { display: flex; flex-direction: column; align-items: center; min-width: 0; }
.us-speed-input {
  width: 116px; border: 1px solid transparent; border-radius: 8px; background: none; text-align: center;
  font-size: 30px !important; font-weight: 600 !important; line-height: 1.2 !important; padding: 0 4px;
  font-variant-numeric: tabular-nums;
}
.us-speed-input:hover:not(:disabled) { border-color: var(--line); }
.us-speed-input:focus { border-color: var(--field-line); }
.us-source { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted); }
.us-source[data-source="creator"], .us-source[data-source="temporary"] { color: var(--accent); }
.us-presets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.us-presets .us-btn { padding: 6px 2px; font-variant-numeric: tabular-nums; }
.us .us-presets .us-btn[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); box-shadow: inset 0 0 0 1.5px var(--accent); }
.us-panel-actions { display: flex; flex-direction: column; gap: 6px; }
.us-panel-actions .us-primary { width: 100%; white-space: normal; }
.us .us-panel-actions .us-primary:disabled { background: var(--accent-soft); color: var(--accent); opacity: 1; }
.us .us-panel-actions .us-primary.us-off:disabled { background: var(--sunken); color: var(--muted); }
.us-panel-row { display: flex; justify-content: space-between; gap: 6px; min-height: 32px; }
.us-panel-row > div { display: flex; }
.us-panel-row .us-btn { min-height: 32px; padding: 4px 8px; font-size: 13px; }
.us-empty { width: 320px; background: var(--surface); padding: 28px 24px 20px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
.us-empty > .us-icon { width: 32px; height: 32px; color: var(--muted); stroke-width: 1.4; }
.us-empty .us-btn { margin-top: 6px; }
.us-empty p + .us-btn { margin-top: 12px; }

/* ---------- Manager ---------- */
.us-manager { background: var(--bg); min-height: 100%; }
.us-page { max-width: 1040px; margin: 0 auto; padding: 28px 24px 48px; }
.us-page-head { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
.us-page-head .us-logo { width: 32px; height: 32px; }
.us-page-head h1 { flex: 1; }
.us-columns { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 24px; align-items: start; }
.us-card { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; }
.us-add { padding: 16px; margin-bottom: 16px; }
.us-form { display: grid; grid-template-columns: minmax(0, 1fr) 88px auto; gap: 10px; align-items: end; }
.us-label { display: flex; flex-direction: column; gap: 5px; font-size: 13px; font-weight: 550; min-width: 0; }
.us-label .us-field { font-weight: 400; font-size: 14px; }
.us-message { margin-top: 10px !important; font-size: 13px; color: var(--muted); }
.us-message[data-kind="error"] { color: var(--danger); }
.us-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.us-search { position: relative; flex: 1 1 200px; }
.us-search .us-icon { position: absolute; left: 10px; top: 9px; color: var(--muted); pointer-events: none; }
.us-search .us-field { padding-left: 36px; }
.us-segments { display: flex; padding: 3px; border-radius: 9px; background: var(--sunken); }
.us-segments button { border: 0; border-radius: 6px; padding: 5px 11px; min-height: 30px; background: none; cursor: pointer; font-size: 13px; color: var(--muted); }
.us-segments button:hover { color: var(--text); }
.us-segments button[aria-pressed="true"] { background: var(--surface); color: var(--text); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / .14); }
.us-count { padding: 10px 16px 0; font-size: 12.5px; color: var(--muted); }
.us-list { list-style: none; margin: 0; padding: 4px 0 6px; }
.us-rule { display: grid; grid-template-columns: minmax(0, 1fr) 72px 112px 76px; align-items: center; gap: 12px; padding: 9px 10px 9px 16px; }
.us-rule + .us-rule { border-top: 1px solid var(--line); }
.us-rule-name { display: block; max-width: 100%; width: fit-content; font-weight: 550; color: inherit; text-decoration: none; }
.us-rule-name:hover { text-decoration: underline; }
.us-rule-speed { font-weight: 600; font-size: 15px; text-align: right; }
.us-rule-date { text-align: right; white-space: nowrap; }
.us-rule-actions { display: flex; justify-content: flex-end; }
.us .us-rule-actions .us-btn { color: var(--muted); }
.us .us-rule-actions .us-btn:hover { color: var(--text); }
.us-rule-edit { display: grid; grid-template-columns: minmax(0, 1fr) 88px auto auto; gap: 8px; align-items: end; padding: 12px 16px; background: var(--accent-soft); }
.us-nothing { padding: 40px 24px 44px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.us-nothing p { max-width: 380px; }
.us-side { display: flex; flex-direction: column; gap: 16px; }
.us-side section { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.us-side h2 + p { margin-top: -7px; }
.us-setting { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 12px; }
.us-setting .us-field { width: 104px; }
.us-setting select.us-field { width: 168px; }
.us-setting-help { grid-column: 1 / -1; }
.us-switch { appearance: none; position: relative; width: 38px; height: 22px; border-radius: 11px; background: var(--field-line); cursor: pointer; transition: background .15s; }
.us-switch::before { content: ""; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: light-dark(#fff, #141617); transition: transform .15s; }
.us-switch:checked { background: var(--accent); }
.us-switch:checked::before { transform: translateX(16px); }
.us-buttons { display: flex; gap: 8px; }
.us-buttons .us-btn { flex: 1; }
.us-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 32px); min-height: 48px; padding: 6px 8px 6px 18px; border-radius: 10px; background: light-dark(#202626, #eceeee); color: light-dark(#fff, #161a1a); box-shadow: var(--shadow); z-index: 2; }
.us-toast span { padding-right: 10px; }
.us .us-toast .us-btn { background: none; color: light-dark(#7fe0d3, #0b6b63); min-height: 32px; padding: 4px 10px; }

.us-dialog { border: 0; padding: 0; border-radius: 14px; background: var(--surface); color: var(--text); box-shadow: var(--shadow); width: min(460px, calc(100vw - 32px)); }
.us-dialog::backdrop { background: rgb(0 0 0 / .45); }
.us-dialog-body { padding: 22px; display: flex; flex-direction: column; gap: 12px; }
.us-skipped { margin: 0; padding: 10px 12px 10px 28px; border-radius: 8px; background: var(--sunken); font-size: 13px; overflow-wrap: anywhere; }
.us-choice { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; width: 100%; padding: 11px 14px; text-align: left; border: 1px solid var(--line); border-radius: 10px; background: none; cursor: pointer; }
.us-choice:hover { background: var(--sunken); }
.us-choice b { font-weight: 600; }
.us-choice.us-choice-danger b { color: var(--danger); }
.us-dialog-foot { display: flex; justify-content: flex-end; }

/* Manager opened inside a page by the userscript */
.us-overlay { border: 0; padding: 0; margin: auto; width: min(1080px, calc(100vw - 32px)); height: min(860px, calc(100vh - 32px)); max-width: none; max-height: none; border-radius: 14px; overflow: auto; overscroll-behavior: contain; background: var(--bg); color: var(--text); box-shadow: var(--shadow); }
.us-overlay::backdrop { background: rgb(0 0 0 / .5); }

@media (max-width: 860px) {
  .us-columns { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 560px) {
  .us-page { padding: 18px 14px 40px; }
  .us-form { grid-template-columns: minmax(0, 1fr) auto; }
  .us-form > :first-child { grid-column: 1 / -1; }
  .us-rule { grid-template-columns: minmax(0, 1fr) auto 76px; }
  .us-rule-date { display: none; }
  .us-rule-edit { grid-template-columns: 1fr 1fr; }
}
@media (prefers-reduced-motion: reduce) { .us * { transition: none !important; } }

/* ---------- In-page control ---------- */
.us-chip {
  display: inline-flex; align-items: center; justify-content: center; height: 28px; min-width: 46px; padding: 0 8px;
  border: 0; border-radius: 14px; background: none; color: #fff !important; cursor: pointer;
  font: 600 13px/1 system-ui, -apple-system, sans-serif !important; font-variant-numeric: tabular-nums; opacity: .92;
}
.us-chip:hover, .us-chip[aria-expanded="true"] { background: rgb(255 255 255 / .16); opacity: 1; }
.us .us-chip[data-own="true"] { color: #6fe0d1 !important; }
.us-popover { border-radius: 14px; overflow: auto; overscroll-behavior: contain; box-shadow: 0 8px 28px rgb(0 0 0 / .5); max-height: inherit; }
`;
