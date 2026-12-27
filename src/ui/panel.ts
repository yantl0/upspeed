import type { EngineState } from '../core/engine';
import type { Translate } from '../core/i18n';
import { PRESETS, formatSpeed, parseSpeedText, roundSpeed, sameSpeed, stepSpeed } from '../core/speed';
import { h, icon, logo } from './dom';

export interface PanelActions {
  setTemporary(rate: number): void;
  clearTemporary(): void;
  remember(creatorId: string): void;
  forget(creatorId: string): void;
  openManager(): void;
}

export interface Panel {
  element: HTMLElement;
  update(state: EngineState): void;
}

/** The speed control shown in the popup and inside the player. */
export function createPanel(t: Translate, actions: PanelActions): Panel {
  let state: EngineState | null = null;

  const name = h('div', { class: 'us-panel-name us-ellipsis' });
  const platform = h('div', { class: 'us-small us-muted' });
  const source = h('div', { class: 'us-source', 'aria-live': 'polite' });
  const input = h('input', {
    class: 'us-speed-input', type: 'text', inputMode: 'decimal', autocomplete: 'off', 'aria-label': t('customSpeed'),
  });
  const step = (direction: 1 | -1) => {
    if (state?.rate != null) actions.setTemporary(stepSpeed(state.rate, direction));
  };
  const slower = h('button', { class: 'us-btn us-iconbtn', type: 'button', title: t('slower'), 'aria-label': t('slower'), onclick: () => step(-1) }, icon('minus'));
  const faster = h('button', { class: 'us-btn us-iconbtn', type: 'button', title: t('faster'), 'aria-label': t('faster'), onclick: () => step(1) }, icon('plus'));
  const showRate = () => {
    input.value = state?.rate != null ? formatSpeed(state.rate) : '–';
    input.removeAttribute('aria-invalid');
  };
  input.addEventListener('focus', () => {
    if (state?.rate != null) input.value = String(roundSpeed(state.rate));
    input.select();
  });
  // 'change' covers Enter as well as leaving the field.
  input.addEventListener('change', () => {
    const speed = parseSpeedText(input.value);
    if (speed !== null) actions.setTemporary(speed);
    else showRate();
  });
  input.addEventListener('blur', showRate);

  const presets = PRESETS.map((speed) => ({
    speed,
    button: h('button', { class: 'us-btn', type: 'button', onclick: () => actions.setTemporary(speed) }, formatSpeed(speed)),
  }));
  const note = h('p', { class: 'us-small us-muted' });
  const remember = h('button', {
    class: 'us-btn us-primary', type: 'button',
    onclick: () => { if (state?.creator) actions.remember(state.creator.id); },
  });
  const undo = h('button', { class: 'us-btn us-plain', type: 'button', onclick: () => actions.clearTemporary() }, t('undoTemporary'));
  const forget = h('button', {
    class: 'us-btn us-plain', type: 'button',
    onclick: () => { if (state?.creator) actions.forget(state.creator.id); },
  }, t('clearRule'));
  const manage = h('button', { class: 'us-btn us-plain', type: 'button', onclick: () => actions.openManager() }, icon('list'), t('manageRules'));

  const element = h('div', { class: 'us-panel' },
    h('div', { class: 'us-panel-head' }, logo(), h('div', { class: 'us-panel-title' }, name, platform)),
    h('div', { class: 'us-speed' }, slower, h('div', { class: 'us-speed-mid' }, input, source), faster),
    h('div', { class: 'us-presets', role: 'group', 'aria-label': t('presets') }, ...presets.map(({ button }) => button)),
    h('div', { class: 'us-panel-actions' },
      note, remember,
      h('div', { class: 'us-panel-row' }, manage, h('div', {}, undo, forget))),
  );

  return {
    element,
    update(next) {
      state = next;
      const { rate, creator, rule } = next;
      const usable = rate !== null && !next.live && !next.ad;

      name.textContent = creator
        ? creator.name || creator.id
        : t(next.status === 'unknown' ? 'creatorUnknown' : 'identifying');
      name.title = name.textContent;
      platform.textContent = t(next.platform);
      source.dataset.source = next.source;
      source.textContent = t(`source_${next.source}`);
      if (input !== (input.getRootNode() as Document | ShadowRoot).activeElement) showRate();

      for (const control of [slower, faster, input]) control.disabled = !usable;
      for (const { speed, button } of presets) {
        button.disabled = !usable;
        button.setAttribute('aria-pressed', String(rate !== null && sameSpeed(rate, speed)));
      }

      note.textContent = next.live ? t('liveNote') : next.ad ? t('adNote') : rate === null ? t('waitingForVideo') : '';
      note.hidden = !note.textContent;

      const saved = usable && rule !== null && sameSpeed(rule, rate);
      const speed = rate === null ? '' : formatSpeed(rate);
      remember.textContent = saved ? t('remembered', { speed })
        : rule !== null && usable ? t('update', { old: formatSpeed(rule), speed })
          : t('remember', { speed });
      remember.disabled = saved || !usable || !creator;
      remember.classList.toggle('us-off', !saved);
      remember.hidden = !usable;
      undo.hidden = next.temporary === null;
      forget.hidden = rule === null;
    },
  };
}
