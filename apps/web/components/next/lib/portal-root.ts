/**
 * Where v2 pop-ups (dialogs, menus) are mounted. The colour tokens switch on
 * the themed root element, so a pop-up mounted on <body> would stay light in
 * dark mode; mounting it inside the themed root keeps it in step with the page.
 */
export function getPortalRoot(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined;
  return document.querySelector<HTMLElement>("body > .radix-themes") ?? undefined;
}
