/**
 * Structural copies of the welper setup-checklist DTOs
 * (`@welpco/types` WelperSetupTaskDto, `@welpco/api-client`
 * WelperSetupChecklistDto) so this package has no dependencies.
 */

/** Post-signup welper dashboard checklist task ids. */
export type WelperSetupTaskId =
  | "emailVerification"
  | "welperServiceArea"
  | "welperOffering"
  | "welperAvailability"
  | "welperBackgroundCheck"
  | "welperGuardian"
  | "welperPayout"
  | "optionalProfile";

/** Post-signup welper task shown on the dashboard setup checklist. */
export interface WelperSetupTask {
  id: WelperSetupTaskId;
  label: string;
  completed: boolean;
  required: boolean;
  /** Deep-link path segment or route hint for the web app. */
  href: string;
  blockingReason?: string;
}

/** `GET /api/profiles/me/setup-checklist` response for a welper. */
export interface WelperSetupChecklist {
  setupTasks: WelperSetupTask[];
  setupComplete: boolean;
  allSetupComplete?: boolean;
  discoverable: boolean;
  isMinorWelper?: boolean;
}
