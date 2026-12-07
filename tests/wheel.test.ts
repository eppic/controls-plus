import { describe, expect, it } from 'vitest';
import { WheelStepper, wheelModifiersMatch } from '@/shared/input/wheel';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';

const LINE = 1;
const PIXEL = 0;
const stepper = (over: Partial<typeof DEFAULT_SETTINGS.input> = {}) =>
  new WheelStepper(() => ({ ...DEFAULT_SETTINGS.input, ...over }));
const ev = (deltaY: number, deltaMode: number, timeStamp = 0, deltaX = 0) => ({ deltaY, deltaMode, timeStamp, deltaX });

describe('WheelStepper', () => {
  it('gives one step per mouse wheel notch, up = increase', () => {
    const s = stepper();
    expect(s.push(ev(-3, LINE))).toBe(1);
    expect(s.push(ev(3, LINE))).toBe(-1);
  });
  it('inverts the mouse wheel when configured', () => {
    expect(stepper({ invertMouseWheel: true }).push(ev(-3, LINE))).toBe(-1);
  });
  it('accumulates trackpad deltas and inverts them by default (natural scrolling)', () => {
    const s = stepper({ trackpadThreshold: 40 });
    expect(s.push(ev(15, PIXEL, 0))).toBe(0);
    expect(s.push(ev(15, PIXEL, 10))).toBe(0);
    // Fingers up with natural scrolling report positive deltaY -> increase.
    expect(s.push(ev(15, PIXEL, 20))).toBe(1);
  });
  it('gives at most one step per trackpad event', () => {
    const s = stepper({ trackpadThreshold: 10, invertTrackpad: false });
    expect(s.push(ev(-100, PIXEL, 0))).toBe(1);
    expect(s.push(ev(-1, PIXEL, 10))).toBe(1);
    expect(s.push(ev(-1, PIXEL, 20))).toBe(0);
  });
  it('resets after a pause or a direction change', () => {
    const s = stepper({ trackpadThreshold: 40 });
    s.push(ev(30, PIXEL, 0));
    expect(s.push(ev(30, PIXEL, 1000))).toBe(0);
    expect(s.push(ev(-30, PIXEL, 1010))).toBe(0);
  });
  it('ignores horizontal scrolling', () => {
    expect(stepper().push(ev(1, LINE, 0, 5))).toBe(0);
  });
});

describe('wheelModifiersMatch', () => {
  const e = (over: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>> & { buttons?: number } = {}) => ({
    ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, buttons: 0, ...over,
  });
  it('requires exactly the configured modifiers', () => {
    expect(wheelModifiersMatch(e({ ctrlKey: true }), ['ctrl'])).toBe(true);
    expect(wheelModifiersMatch(e({ ctrlKey: true, shiftKey: true }), ['ctrl'])).toBe(false);
    expect(wheelModifiersMatch(e(), ['ctrl'])).toBe(false);
  });
  it('supports the right mouse button and combinations', () => {
    expect(wheelModifiersMatch(e({ buttons: 2 }), ['rightButton'])).toBe(true);
    expect(wheelModifiersMatch(e({ buttons: 2, altKey: true }), ['alt', 'rightButton'])).toBe(true);
  });
  it('never matches while Meta is held', () => {
    expect(wheelModifiersMatch(e({ ctrlKey: true, metaKey: true }), ['ctrl'])).toBe(false);
  });
  it('never matches an empty configuration', () => {
    expect(wheelModifiersMatch(e(), [])).toBe(false);
  });
});
