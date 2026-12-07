/**
 * Suppresses the context menu for a right-button press that was used as a wheel
 * modifier (right button held + wheel), so releasing it does not open a menu.
 */
let usedDuringPress = false;

export function markRightButtonUsed(): void {
  usedDuringPress = true;
  // On Linux the context menu opens on press, before the wheel is used: close YouTube's menu.
  for (const menu of document.querySelectorAll<HTMLElement>('.ytp-contextmenu')) menu.style.display = 'none';
}

export function installContextMenuGuard(signal: AbortSignal): void {
  window.addEventListener(
    'mousedown',
    (e) => {
      if (e.button === 2) usedDuringPress = false;
    },
    { capture: true, signal },
  );
  window.addEventListener(
    'contextmenu',
    (e) => {
      if (!usedDuringPress) return;
      usedDuringPress = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, signal },
  );
}
