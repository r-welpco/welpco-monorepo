/** Whole rates read "$32"; rates with cents keep both decimals. */
export function formatHourlyRate(rate: number, locale: string, whole: (amount: number) => string): string {
  return Number.isInteger(rate)
    ? whole(rate)
    : new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "CAD",
        currencyDisplay: "narrowSymbol",
      }).format(rate);
}

/** Privacy-safe welper name: the API's display name, else first name + last initial. */
export function welperShortName(
  profile:
    | { displayName?: string | null; firstName?: string | null; lastName?: string | null }
    | null
    | undefined,
  fallback = "Welper",
): string {
  const fromApi = profile?.displayName?.trim();
  if (fromApi) return fromApi;
  const first = profile?.firstName?.trim();
  const last = profile?.lastName?.trim();
  if (first && last) return `${first} ${last.charAt(0).toUpperCase()}.`;
  if (first) return first;
  if (last) return `${last.charAt(0).toUpperCase()}.`;
  return fallback;
}
