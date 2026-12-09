import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkPlayersSoon, onPlayersChanged } from '@/shared/player/watch';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

let stops: (() => void)[] = [];
afterEach(() => {
  stops.forEach((s) => s());
  stops = [];
  document.body.innerHTML = '';
});

describe('onPlayersChanged', () => {
  it('runs every callback once in the next frame, then after page changes', async () => {
    const a = vi.fn();
    const b = vi.fn();
    stops.push(onPlayersChanged(a), onPlayersChanged(b));
    await frame();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    document.body.append(document.createElement('div'));
    document.body.append(document.createElement('div'));
    await frame();
    await frame();
    expect(a).toHaveBeenCalledTimes(2);

    checkPlayersSoon();
    await frame();
    expect(b).toHaveBeenCalledTimes(3);
  });

  it('stops calling a callback once it is stopped', async () => {
    const a = vi.fn();
    const stop = onPlayersChanged(a);
    await frame();
    stop();
    document.body.append(document.createElement('div'));
    await frame();
    await frame();
    expect(a).toHaveBeenCalledTimes(1);
  });
});
