/**
 * Fills `{name}` placeholders, matching how the web fills raw message
 * templates (e.g. "Bio must be at least {min} characters").
 */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
