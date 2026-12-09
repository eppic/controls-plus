/**
 * One observer for everything we keep in YouTube's players: YouTube builds and rebuilds them
 * at any time, so each callback runs (at most once per frame) after the page changed.
 */
type Callback = () => void;

const callbacks = new Set<Callback>();
let observer: MutationObserver | null = null;
let scheduled = false;

function run(): void {
  scheduled = false;
  for (const callback of [...callbacks]) callback();
}

/** Runs every callback in the next frame, e.g. after a setting changed where things belong. */
export function checkPlayersSoon(): void {
  if (scheduled || callbacks.size === 0) return;
  scheduled = true;
  requestAnimationFrame(run);
}

/** Calls `callback` in the next frame and after every change of the page. Returns a function that stops it. */
export function onPlayersChanged(callback: Callback): () => void {
  callbacks.add(callback);
  if (!observer) {
    observer = new MutationObserver(checkPlayersSoon);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  checkPlayersSoon();
  return () => {
    callbacks.delete(callback);
    if (callbacks.size > 0) return;
    observer?.disconnect();
    observer = null;
  };
}
