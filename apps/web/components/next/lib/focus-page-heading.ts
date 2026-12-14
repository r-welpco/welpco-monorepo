/** In-place screen changes can leave the body scrolled even when window.scrollY is zero. */
export function focusPageHeading(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.focus({ preventScroll: true });
  const page = heading.closest(".nx-page") ?? heading;
  page.scrollIntoView({ block: "start", behavior: "instant" });
}
