/**
 * True when `url` is a page of our own web app (`base`, an origin with no
 * trailing slash). A plain prefix test isn't enough: `https://welpco.com`
 * is also a prefix of `https://welpco.com.evil.example`.
 */
export function isOwnPage(url: string, base: string): boolean {
  if (!base) return false;
  if (url === base) return true;
  return ["/", "?", "#"].some((separator) => url.startsWith(base + separator));
}
