/** Keep reloads and shared URLs on the visible tab without adding a history entry per arrow key. */
export function replaceTab(tab: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", tab);
  window.history.replaceState(null, "", url);
}
