export function formatAdminAddress(address: Record<string, string> | null | undefined): string {
  if (!address || typeof address !== "object") return "—";
  const parts = [
    address.line1 ?? address.street ?? address.addressLine1,
    address.line2 ?? address.addressLine2,
    [address.city, address.province ?? address.state, address.postalCode ?? address.zip]
      .filter(Boolean)
      .join(", "),
    address.country,
  ].filter((p): p is string => typeof p === "string" && p.trim().length > 0);
  return parts.length > 0 ? parts.join("\n") : "—";
}

export function formatAdminMoneyMajor(
  amount: number | null | undefined,
  currency = "CAD",
): string {
  if (amount == null || !Number.isFinite(amount)) return "—";
  return `${amount.toFixed(2)} ${currency.toUpperCase()}`;
}

export function formatAdminMoneyCents(cents: number, currency: string): string {
  return formatAdminMoneyMajor(cents / 100, currency);
}

export function formatAdminStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

export function shortId(id: string, len = 8): string {
  return id.length > len ? `${id.slice(0, len)}…` : id;
}

export function formatRecordStatus(value?: string | null) {
  return value ? formatAdminStatusLabel(value.charAt(0).toUpperCase() + value.slice(1)) : "—";
}

// A scheduled date is a calendar day at the service location, independent of the viewer's timezone.
const dayFormat = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeZone: "UTC" });

export function formatScheduledDay(value?: string | null) {
  if (!value) return null;
  const date = Date.parse(value);
  return Number.isNaN(date) ? value : dayFormat.format(date);
}
