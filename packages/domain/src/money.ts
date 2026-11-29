/** Intl locale used for CAD amounts: "fr*" → fr-CA, anything else → en-CA (same as web). */
export function cadLocale(locale: string): "fr-CA" | "en-CA" {
  return locale.toLowerCase().startsWith("fr") ? "fr-CA" : "en-CA";
}

/** Formats a dollar amount as CAD, e.g. 12.5 → "$12.50" (en) / "12,50 $" (fr). */
export function formatCad(amountDollars: number, locale = "en"): string {
  return new Intl.NumberFormat(cadLocale(locale), {
    style: "currency",
    currency: "CAD",
  }).format(amountDollars);
}

/** Formats an integer cent amount as CAD, e.g. 1250 → "$12.50". */
export function formatCadFromCents(cents: number, locale = "en"): string {
  return formatCad(cents / 100, locale);
}
