import type { ZodError } from "zod";

/**
 * Fills `{name}` placeholders, matching how the web fills raw message
 * templates (e.g. "Bio must be at least {min} characters").
 */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** First message per top-level field from a failed parse, e.g. `{ email: "Enter a valid email" }`. */
export function fieldErrors<T extends string = string>(error: ZodError): Partial<Record<T, string>> {
  const out: Partial<Record<T, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in out)) out[key as T] = issue.message;
  }
  return out;
}
