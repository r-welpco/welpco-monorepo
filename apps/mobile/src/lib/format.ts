/** Joins items as a sentence list ("a, b and c"); falls back where Intl.ListFormat is missing. */
export function joinList(items: string[], locale: string): string {
  if (typeof Intl.ListFormat === "function") {
    return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items);
  }
  const and = locale.startsWith("fr") ? " et " : " and ";
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")}${and}${items.at(-1)}`;
}
