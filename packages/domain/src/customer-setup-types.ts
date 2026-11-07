/**
 * Structural copies of the customer setup-checklist DTOs
 * (`@welpco/types` CustomerSetupTaskDto, `@welpco/api-client`
 * CustomerSetupChecklistDto) so this package has no dependencies.
 */

/** Post-signup customer dashboard checklist task ids. */
export type CustomerSetupTaskId = "emailVerification" | "optionalProfile" | "customerPayment";

/** Post-signup customer task shown on the dashboard setup checklist. */
export interface CustomerSetupTask {
  id: CustomerSetupTaskId;
  label: string;
  completed: boolean;
  required: boolean;
  href: string;
  blockingReason?: string;
}

/** `GET /api/profiles/me/setup-checklist` response. */
export interface CustomerSetupChecklist {
  setupTasks: CustomerSetupTask[];
  setupComplete: boolean;
  allSetupComplete?: boolean;
}
