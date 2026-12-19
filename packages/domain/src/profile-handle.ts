export function handleIssue(value: string) {
  const handle = value.trim().toLowerCase();
  if (!handle) return "required";
  if (handle.length < 3 || handle.length > 30) return "length";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(handle)) return "format";
  return null;
}

// Suggestions use only public text. Availability is decided when the owner confirms.
export function suggestHandles(displayName: string, service?: string): string[] {
  const slug = (text: string) => text.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const name = slug(displayName);
  const first = name.split("-")[0];
  if (!first) return [];
  const category = service && slug(service);
  return [...new Set([name, category ? `${first}-${category}` : first])]
    .filter((choice) => !handleIssue(choice));
}
