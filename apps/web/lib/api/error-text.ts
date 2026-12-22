import { ApiClientError } from "./client";

/**
 * What to tell the person about a failed action. The API explains the requests it refuses;
 * a dropped connection, a server fault or an ended session only carry technical text.
 */
export function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    const status = error.statusCode ?? 0;
    return status >= 400 && status < 500 && status !== 401 && error.message ? error.message : fallback;
  }
  return error instanceof Error && !(error instanceof TypeError) && error.message ? error.message : fallback;
}

/** The address points at nothing this person can open, so trying again won't help. */
export function isMissing(error: unknown): boolean {
  return error instanceof ApiClientError && [400, 403, 404].includes(error.statusCode ?? 0);
}
