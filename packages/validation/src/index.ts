/**
 * @welpco/validation — zod schema factories shared by web and mobile.
 * Rules mirror the BFF DTOs; each app supplies translated messages.
 */
export * from "./auth";
export { fieldErrors, fillTemplate } from "./format";
