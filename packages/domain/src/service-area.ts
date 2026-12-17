/** Search returns a country/province pair plus an optional service city. */
export function serviceLocality({ city, location }: { city?: string | null; location: string }): string {
  const [country, province] = location.split(",").map((part) => part.trim());
  if (city?.trim()) return [city.trim(), province].filter(Boolean).join(", ");
  return province || (country !== "—" ? country : "");
}
