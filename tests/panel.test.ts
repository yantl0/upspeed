// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../src/core/engine';
import { createTranslate } from '../src/core/i18n';
import { createPanel } from '../src/ui/panel';
import { ALICE, BOB } from './helpers';

const base: EngineState = {
  platform: 'youtube', status: 'ready', creator: ALICE, rate: 2, rule: 2, platformDefault: null,
  autoRemember: false, temporary: null, source: 'creator', live: false, ad: false,
};
const actions = { setSpeed: vi.fn(), setPlatformDefault: vi.fn(), setAutoRemember: vi.fn(), forget: vi.fn(), openManager: vi.fn() };

function show(patch: Partial<EngineState> = {}, language: 'zh' | 'en' = 'zh') {
  const panel = createPanel(createTranslate(language), actions);
  document.body.replaceChildren(panel.element);
  panel.update({ ...base, ...patch });
  const get = <T extends HTMLElement>(selector: string) => panel.element.querySelector<T>(selector)!;
  return {
    panel, get,
    number: get<HTMLInputElement>('.us-speed-input'),
    slider: get<HTMLInputElement>('.us-slider'),
    check: get<HTMLInputElement>('.us-check'),
    setDefault: get<HTMLButtonElement>('.us-panel-actions button'),
    defaults: () => [...panel.element.querySelectorAll('.us-default')].map((row) => row.textContent),
  };
}

beforeEach(() => vi.clearAllMocks());

describe('speed panel', () => {
  it('shows speed, presets and both defaults together', () => {
    const p = show();
    expect(p.number.value).toBe('2.00x');
    expect([...p.panel.element.querySelectorAll('.us-preset')].map((e) => e.textContent)).toEqual(['1.0正常', '1.25', '1.5', '2.0', '3.0']);
    expect(p.get('[aria-pressed=true]').textContent).toBe('2.0');
    expect(p.defaults()).toEqual(['YouTube 默认未设置', '博主默认 · Alice2.00x']);
    p.panel.update({ ...base, platformDefault: 1.25, rule: null, source: 'platform' });
    expect(p.defaults()).toEqual(['YouTube 默认1.25x', '博主默认 · Alice未设置']);
    expect(p.get('.us-clear').hidden).toBe(true);
  });

  it('spaces the Chinese platform name correctly', () => {
    const p = show({ platform: 'bilibili' });
    expect(p.setDefault.textContent).toBe('设为哔哩哔哩默认');
    expect(p.setDefault.title).toBe('将 2.00x 设为哔哩哔哩默认倍速');
  });

  it('shows speeds beyond the slider correctly', () => {
    const p = show({ rate: 4 });
    expect(p.number.value).toBe('4.00x');
    expect(p.slider.value).toBe('3');
    expect(p.slider.getAttribute('aria-valuetext')).toBe('4x');
    p.get('.us-round:last-of-type').click();
    expect(actions.setSpeed).toHaveBeenCalledWith(4.05, true, ALICE.id);
  });

  it('previews while dragging, commits on release and ignores late updates meanwhile', () => {
    const p = show();
    p.slider.value = '1.5';
    p.slider.dispatchEvent(new Event('input'));
    expect(actions.setSpeed).toHaveBeenLastCalledWith(1.5, false, ALICE.id);
    p.panel.update(base);
    expect(p.slider.value).toBe('1.5');
    expect(p.number.value).toBe('1.50x');
    p.slider.dispatchEvent(new Event('change'));
    expect(actions.setSpeed).toHaveBeenLastCalledWith(1.5, true, ALICE.id);
  });

  it('names the creator shown when dragging or typing began, even if the video changes meanwhile', () => {
    const p = show();
    p.slider.value = '1.5';
    p.slider.dispatchEvent(new Event('input'));
    p.panel.update({ ...base, creator: BOB });
    p.slider.dispatchEvent(new Event('change'));
    expect(actions.setSpeed).toHaveBeenLastCalledWith(1.5, true, ALICE.id);
    p.slider.dispatchEvent(new Event('change'));
    expect(actions.setSpeed).toHaveBeenLastCalledWith(1.5, true, BOB.id);
    p.panel.update(base);
    p.number.focus();
    p.number.value = '1.7';
    p.panel.update({ ...base, creator: BOB });
    p.number.dispatchEvent(new Event('change'));
    expect(actions.setSpeed).toHaveBeenLastCalledWith(1.7, true, ALICE.id);
  });

  it('reports the checkbox with the creator shown and follows the stored preference', () => {
    const p = show();
    p.check.click();
    expect(actions.setAutoRemember).toHaveBeenCalledWith(true, ALICE.id);
    p.panel.update({ ...base, autoRemember: true });
    expect(p.check.checked).toBe(true);
    p.check.click();
    expect(actions.setAutoRemember).toHaveBeenLastCalledWith(false, ALICE.id);
  });

  it('offers the platform default only when it would change something', () => {
    const p = show({ platformDefault: 1.5 });
    p.setDefault.click();
    expect(actions.setPlatformDefault).toHaveBeenCalledTimes(1);
    p.panel.update({ ...base, platformDefault: 2 });
    p.setDefault.click();
    expect(actions.setPlatformDefault).toHaveBeenCalledTimes(1);
  });

  it('clears the creator’s speed and keeps the keyboard focus', () => {
    const p = show();
    p.get('.us-clear').click();
    expect(actions.forget).toHaveBeenCalledWith(ALICE.id);
    expect(document.activeElement).toBe(p.check);
  });

  it('disables adjustment and explains why during live streams and ads', () => {
    for (const patch of [{ live: true }, { ad: true }]) {
      const p = show(patch, 'en');
      expect([p.slider.disabled, p.number.disabled, p.setDefault.getAttribute('aria-disabled')]).toEqual([true, true, 'true']);
      expect(p.get('.us-source').textContent).toMatch(/Live|ad is playing/);
    }
  });
});
