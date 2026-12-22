/** French names of the public holidays the API lists; it stores one name for both languages. */
const FRENCH: Record<string, string> = {
  "New Year's Day": "Jour de l’An",
  "Family Day": "Jour de la famille",
  "Victoria Day": "Fête de la Reine",
  "Canada Day": "Fête du Canada",
  "Independence Day": "Jour de l’Indépendance",
  "Labour Day": "Fête du Travail",
  "Labor Day": "Fête du Travail",
  Thanksgiving: "Action de grâce",
  "Christmas Day": "Noël",
};

/** A holiday's name in the reader's language; a name we don't know is shown as stored. */
export function holidayName(name: string, locale: string): string {
  return locale.startsWith("fr") ? (FRENCH[name] ?? name) : name;
}
