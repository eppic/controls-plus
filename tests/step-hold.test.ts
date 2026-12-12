import { describe, expect, it } from 'vitest';
import { StepHold } from '@/shared/input/step-hold';

describe('StepHold up only (volume at 100%)', () => {
  it('stops steps up after reaching it from below, until a pause', () => {
    const hold = new StepHold(100, true);
    expect(hold.blocks(95, 100, 0, 400)).toBe(false);
    expect(hold.blocks(100, 105, 100, 400)).toBe(true);
    // Each stopped step starts the wait again.
    expect(hold.blocks(100, 105, 450, 400)).toBe(true);
    expect(hold.blocks(100, 105, 900, 400)).toBe(false);
    expect(hold.blocks(105, 110, 950, 400)).toBe(false);
  });
  it('lets steps down and steps that start at the value through', () => {
    const hold = new StepHold(100, true);
    expect(hold.blocks(95, 100, 0, 400)).toBe(false);
    expect(hold.blocks(100, 95, 10, 400)).toBe(false);
    expect(hold.blocks(95, 90, 40, 400)).toBe(false);
    // Already at 100% (not reached by a step up): no wait.
    expect(hold.blocks(100, 105, 50, 400)).toBe(false);
    // Coming down from the boost to 100% doesn't hold.
    expect(hold.blocks(105, 100, 60, 400)).toBe(false);
    expect(hold.blocks(100, 95, 70, 400)).toBe(false);
  });
  it('a held key stays until released, a new press goes on after the short wait', () => {
    const hold = new StepHold(100, true);
    expect(hold.blocks(95, 100, 0, 150, true)).toBe(false);
    expect(hold.blocks(100, 105, 500, 150, true)).toBe(true);
    expect(hold.blocks(100, 105, 530, 150, true)).toBe(true);
    expect(hold.blocks(100, 105, 600, 150)).toBe(true);
    expect(hold.blocks(100, 105, 800, 150)).toBe(false);
  });
});

describe('StepHold both ways (speed at 1×)', () => {
  it('holds going on in either direction', () => {
    const hold = new StepHold(1);
    expect(hold.blocks(0.9, 1, 0, 400)).toBe(false);
    expect(hold.blocks(1, 1.1, 100, 400)).toBe(true);
    expect(hold.blocks(1, 1.1, 600, 400)).toBe(false);
    expect(hold.blocks(1.1, 1, 700, 400)).toBe(false);
    expect(hold.blocks(1, 0.9, 800, 400)).toBe(true);
    expect(hold.blocks(1, 0.9, 1300, 400)).toBe(false);
  });
  it('turning back is never held', () => {
    const hold = new StepHold(1);
    expect(hold.blocks(1.1, 1, 0, 400)).toBe(false);
    expect(hold.blocks(1, 1.1, 10, 400)).toBe(false);
  });
});
