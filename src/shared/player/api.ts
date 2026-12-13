/**
 * YouTube's player API: the methods YouTube defines on the player element. Content scripts see
 * the page's objects through Xray wrappers (Firefox); `wrappedJSObject` reaches those methods.
 * `T` lists the methods a caller uses, all optional: check each before calling it.
 */
export function playerApi<T extends object>(player: HTMLElement): T {
  return ((player as { wrappedJSObject?: T }).wrappedJSObject ?? player) as T;
}
