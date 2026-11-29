/**
 * Appends query parameters to a URL that may already have a query string.
 *
 * Stripe return URLs were built as `${path}?connect=return` where `path`
 * already contained `?tab=payout`, producing `?tab=payout?connect=return`:
 * the second `?` is part of the `tab` value, so `connect`, `payment` and
 * `session_id` never parsed on return. Values are appended verbatim (not
 * percent-encoded) so Stripe placeholders like `{CHECKOUT_SESSION_ID}` survive.
 */
export function appendQuery(url: string, params: Record<string, string>): string {
  const hashIndex = url.indexOf('#');
  const base = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex);
  const query = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${value}`)
    .join('&');
  if (!query) return url;
  const separator = base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?';
  return `${base}${separator}${query}${hash}`;
}
