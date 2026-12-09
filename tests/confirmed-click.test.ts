import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { deleteButton, onConfirmedClick } from '@/shared/ui/confirmed-click';

beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
  document.body.innerHTML = '';
});

afterEach(() => vi.useRealTimers());

describe('deleteButton', () => {
  it('is a trash icon that asks in visible text first, then deletes', () => {
    const action = vi.fn();
    const button = deleteButton('Delete', action);
    document.body.append(button);
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.textContent).toBe('');
    expect(button.getAttribute('aria-label')).toBe('Delete');

    button.click();
    expect(action).not.toHaveBeenCalled();
    expect(button.classList.contains('confirming')).toBe(true);
    expect(button.textContent).toBe('msg:removeConfirm');
    expect(button.getAttribute('aria-label')).toBe('msg:removeConfirm');
    expect(button.querySelector('svg')).not.toBeNull();

    button.click();
    expect(action).toHaveBeenCalledOnce();
    expect(button.classList.contains('confirming')).toBe(false);
    expect(button.textContent).toBe('');
    expect(button.getAttribute('aria-label')).toBe('Delete');
  });

  it('is cancelled by Escape, blur and the timeout', () => {
    vi.useFakeTimers();
    const action = vi.fn();
    const button = deleteButton('Delete', action);
    document.body.append(button);
    const asking = () => button.classList.contains('confirming');

    button.click();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(asking()).toBe(false);

    button.click();
    button.dispatchEvent(new FocusEvent('blur'));
    expect(asking()).toBe(false);

    button.click();
    vi.advanceTimersByTime(4000);
    expect(asking()).toBe(false);
    expect(button.title).toBe('Delete');
    expect(action).not.toHaveBeenCalled();
  });

  it('deletes at once without confirm', () => {
    const action = vi.fn();
    deleteButton('Discard', action, { confirm: false }).click();
    expect(action).toHaveBeenCalledOnce();
  });

  it('restores a label changed since setup (language switch)', () => {
    const button = deleteButton('Delete', () => {});
    button.title = 'Löschen';
    button.setAttribute('aria-label', 'Löschen');
    button.click();
    button.dispatchEvent(new FocusEvent('blur'));
    expect(button.title).toBe('Löschen');
    expect(button.getAttribute('aria-label')).toBe('Löschen');
  });
});

describe('onConfirmedClick on a text button', () => {
  it('swaps the text while asking', () => {
    const action = vi.fn();
    const button = document.createElement('button');
    button.textContent = 'Reset';
    onConfirmedClick(button, action, 'backupReset');
    button.click();
    expect(button.textContent).toBe('msg:backupReset');
    button.click();
    expect(action).toHaveBeenCalledOnce();
    expect(button.textContent).toBe('Reset');
  });
});
