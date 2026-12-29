import type { EngineState } from '../core/engine';
import type { Translate } from '../core/i18n';
import {
  PRESETS, SLIDER_MAX, SLIDER_MIN, SPEED_STEP, formatSpeed, formatSpeedFixed, parseSpeedText, roundSpeed, sameSpeed, stepSpeed,
} from '../core/speed';
import { h, icon } from './dom';

export interface PanelActions {
  /** `done` is false while the slider is being dragged. `creatorId` is who was shown when the user began. */
  setSpeed(rate: number, done: boolean, creatorId: string | null): void;
  setPlatformDefault(): void;
  setAutoRemember(on: boolean, creatorId: string | null): void;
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
  let sliding = false;
  const shown = () => state?.creator?.id ?? null;
  /** The video can change by itself while the user is still dragging or typing. */
  let startedFor: string | null = null;
  /** Chinese puts a space next to "YouTube" but not between two Chinese words. */
  const withSite = (...args: Parameters<Translate>) =>
    t(...args).replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, '');

  // ---------- Speed ----------

  const input = h('input', {
    class: 'us-speed-input', type: 'text', inputMode: 'decimal', autocomplete: 'off', 'aria-label': t('customSpeed'),
  });
  const caption = h('div', { class: 'us-source', 'aria-live': 'polite' });
  const showRate = (rate = state?.rate) => { input.value = rate != null ? formatSpeedFixed(rate) : '–'; };
  input.addEventListener('focus', () => {
    startedFor = shown();
    if (state?.rate != null) input.value = String(roundSpeed(state.rate));
    input.select();
  });
  // 'change' covers Enter as well as leaving the field.
  input.addEventListener('change', () => {
    const speed = parseSpeedText(input.value);
    if (speed !== null) actions.setSpeed(speed, true, startedFor);
    else showRate();
  });
  input.addEventListener('blur', () => showRate());

  const stepButton = (direction: 1 | -1) => {
    const label = t(direction > 0 ? 'faster' : 'slower');
    return h('button', {
      class: 'us-btn us-round', type: 'button', title: label, 'aria-label': label,
      onclick: () => { if (state?.rate != null) actions.setSpeed(stepSpeed(state.rate, direction), true, shown()); },
    }, icon(direction > 0 ? 'plus' : 'minus'));
  };
  const slower = stepButton(-1);
  const faster = stepButton(1);

  const slider = h('input', {
    class: 'us-slider', type: 'range', min: String(SLIDER_MIN), max: String(SLIDER_MAX), step: String(SPEED_STEP),
    'aria-label': t('slider'),
  });
  const showSlider = (rate: number | null) => {
    // Rates outside the range sit at the end; the number above always shows the real one.
    const position = Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, rate ?? 1));
    if (!sliding) slider.value = String(position);
    slider.style.setProperty('--fill', `${((position - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN)) * 100}%`);
    slider.setAttribute('aria-valuetext', rate === null ? '–' : formatSpeed(rate));
  };
  const slide = (done: boolean) => {
    if (!sliding) startedFor = shown();
    sliding = !done;
    const rate = roundSpeed(slider.valueAsNumber);
    showSlider(rate);
    showRate(rate);
    actions.setSpeed(rate, done, startedFor);
  };
  slider.addEventListener('input', () => slide(false));
  slider.addEventListener('change', () => slide(true));

  const presets = PRESETS.map((speed) => {
    const text = Number.isInteger(speed) ? speed.toFixed(1) : String(speed);
    const normal = speed === 1 ? t('normal') : '';
    const button = h('button', {
      class: 'us-btn', type: 'button', 'aria-label': normal ? `${text} ${normal}` : text, onclick: () => actions.setSpeed(speed, true, shown()),
    }, text);
    return { speed, button, item: h('div', { class: 'us-preset' }, button, normal && h('span', { 'aria-hidden': 'true' }, normal)) };
  });

  // ---------- Defaults ----------

  const platformName = h('dt', { class: 'us-ellipsis' });
  const platformValue = h('dd', { class: 'us-num' });
  const platformRow = h('div', { class: 'us-default' }, platformName, platformValue);
  const creatorName = h('b');
  const creatorLabel = h('dt', { class: 'us-ellipsis' }, t('creatorDefault'), ' · ', creatorName);
  const creatorText = h('span');
  const clear = h('button', {
    class: 'us-btn us-plain us-clear', type: 'button', title: t('clearRule'), 'aria-label': t('clearRule'),
    onclick: () => {
      if (!state?.creator) return;
      actions.forget(state.creator.id);
      autoRemember.focus({ preventScroll: true }); // this button is about to disappear
    },
  }, icon('close'));
  const creatorValue = h('dd', { class: 'us-num' }, creatorText, clear);
  const creatorRow = h('div', { class: 'us-default' }, creatorLabel, creatorValue);

  const setDefault = h('button', {
    class: 'us-btn', type: 'button',
    // aria-disabled instead of disabled, so that using the button does not lose the keyboard focus.
    onclick: () => { if (setDefault.getAttribute('aria-disabled') !== 'true') actions.setPlatformDefault(); },
  });
  const autoRemember = h('input', {
    class: 'us-check', type: 'checkbox',
    onchange: () => actions.setAutoRemember(autoRemember.checked, state?.creator?.id ?? null),
  });

  const element = h('div', { class: 'us-panel' },
    h('div', { class: 'us-speed' }, input, caption),
    h('div', { class: 'us-slide' }, slower, slider, faster),
    h('div', { class: 'us-presets', role: 'group', 'aria-label': t('presets') }, ...presets.map(({ item }) => item)),
    h('dl', { class: 'us-defaults', 'aria-label': t('defaultSpeeds') }, platformRow, creatorRow),
    h('div', { class: 'us-panel-actions' },
      setDefault,
      h('label', { class: 'us-btn', title: t('autoRememberHelp') }, autoRemember, h('span', {}, t('autoRemember')))),
    h('div', { class: 'us-panel-foot' },
      h('button', { class: 'us-btn us-plain', type: 'button', onclick: () => actions.openManager() }, icon('list'), t('manageRules'))));

  const showDefault = (row: HTMLElement, value: HTMLElement, text: HTMLElement, speed: number | null, active: boolean) => {
    text.textContent = speed === null ? t('notSet') : formatSpeedFixed(speed);
    value.classList.toggle('us-unset', speed === null);
    row.dataset.active = String(active);
  };

  return {
    element,
    update(next) {
      state = next;
      const { rate, creator, rule, platformDefault } = next;
      const usable = rate !== null && !next.live && !next.ad;
      const site = t(next.platform);

      if (!sliding) {
        if (input !== (input.getRootNode() as Document | ShadowRoot).activeElement) showRate();
        showSlider(rate);
      }
      caption.textContent = next.live ? t('liveNote') : next.ad ? t('adNote')
        : rate === null ? t('waitingForVideo') : t(`source_${next.source}`);
      for (const control of [slower, faster, input, slider]) control.disabled = !usable;
      for (const { speed, button } of presets) {
        button.disabled = !usable;
        button.setAttribute('aria-pressed', String(rate !== null && sameSpeed(rate, speed)));
      }

      platformName.textContent = withSite('platformDefault', { platform: site });
      showDefault(platformRow, platformValue, platformValue, platformDefault, next.source === 'platform');
      creatorName.textContent = creator
        ? creator.name || creator.handle || creator.id
        : t(next.status === 'unknown' ? 'creatorUnknown' : 'identifying');
      creatorLabel.title = creatorName.textContent;
      showDefault(creatorRow, creatorValue, creatorText, rule, next.source === 'creator');
      clear.hidden = rule === null;

      const isDefault = rate !== null && platformDefault !== null && sameSpeed(rate, platformDefault);
      const speed = rate === null ? '' : formatSpeedFixed(rate);
      setDefault.textContent = withSite('setPlatformDefault', { platform: site });
      setDefault.title = withSite(isDefault ? 'isPlatformDefault' : 'setPlatformDefaultLabel', { speed, platform: site });
      setDefault.setAttribute('aria-disabled', String(!usable || isDefault));
      autoRemember.checked = next.autoRemember;
    },
  };
}
