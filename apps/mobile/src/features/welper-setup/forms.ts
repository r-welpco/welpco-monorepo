/**
 * Pure rules behind the welper setup screens (photo and bio, services,
 * service area, background check), kept out of the screens so they can be
 * tested without rendering.
 */
import type { ServiceArea, ServiceOffering } from "@welpco/api-client";
import type { BackgroundCheckStatusResponse } from "@welpco/api-client/services/background-check-service";
import { formatPostalCode } from "@/features/booking/address-form";

// ─── Services ──────────────────────────────────────────────────────────────

/** Same bounds as the BFF's CreateServiceOfferingDto. */
export const RATE_MIN = 1;
export const RATE_MAX = 1000;
export const EXPERIENCE_MAX = 50;
export const DESCRIPTION_MIN = 10;
export const DESCRIPTION_MAX = 1000;

export interface OfferingFormValues {
  categoryId: string;
  subcategoryIds: string[];
  description: string;
  rate: string;
  experience: string;
  active: boolean;
}

export const EMPTY_OFFERING: OfferingFormValues = {
  categoryId: "",
  subcategoryIds: [],
  description: "",
  rate: "",
  experience: "",
  active: true,
};

/** The part of a category these rules need (the public category list has no more). */
export interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
}

export type OfferingField = "categoryId" | "description" | "rate" | "experience";
export type OfferingError = "required" | "tooShort" | "tooLong" | "rateRange" | "experienceRange";

/** Top-level categories, and the sub-categories of one of them, in display order. */
export function mainCategories<T extends CategoryNode>(all: readonly T[]): T[] {
  return all.filter((category) => !category.parentId);
}
export function subcategoriesOf<T extends CategoryNode>(all: readonly T[], parentId: string): T[] {
  return parentId ? all.filter((category) => category.parentId === parentId) : [];
}

/**
 * An offering stores a category that may be a sub-category (older data). The
 * form always works with the main category plus chosen sub-categories.
 */
export function offeringToForm(offering: ServiceOffering, all: readonly CategoryNode[]): OfferingFormValues {
  const stored = all.find((category) => category.id === offering.categoryId);
  const main = stored?.parentId ?? offering.categoryId;
  const subs = new Set(offering.subcategoryIds ?? []);
  if (stored?.parentId) subs.add(stored.id);
  return {
    categoryId: main,
    subcategoryIds: [...subs],
    description: offering.description ?? "",
    // The API can send "18.00"; show it as the welper would type it.
    rate: offering.hourlyRate ? String(Number(offering.hourlyRate)) : "",
    experience: String(offering.experienceYears ?? ""),
    active: offering.active !== false,
  };
}

export function parseAmount(text: string): number {
  return Number(text.trim().replace(",", "."));
}

export function validateOffering(values: OfferingFormValues): Partial<Record<OfferingField, OfferingError>> {
  const errors: Partial<Record<OfferingField, OfferingError>> = {};
  if (!values.categoryId) errors.categoryId = "required";
  const description = values.description.trim();
  if (!description) errors.description = "required";
  else if (description.length < DESCRIPTION_MIN) errors.description = "tooShort";
  else if (description.length > DESCRIPTION_MAX) errors.description = "tooLong";
  const rate = parseAmount(values.rate);
  if (!values.rate.trim()) errors.rate = "required";
  else if (!Number.isFinite(rate) || rate < RATE_MIN || rate > RATE_MAX) errors.rate = "rateRange";
  if (values.experience.trim()) {
    const years = Number(values.experience.trim());
    if (!Number.isInteger(years) || years < 0 || years > EXPERIENCE_MAX) errors.experience = "experienceRange";
  }
  return errors;
}

/** What the API expects for a create or an update. */
export function offeringPayload(values: OfferingFormValues) {
  return {
    title: "",
    categoryId: values.categoryId,
    subcategoryIds: values.subcategoryIds,
    description: values.description.trim(),
    hourlyRate: Math.round(parseAmount(values.rate) * 100) / 100,
    experienceYears: values.experience.trim() ? Number(values.experience.trim()) : 0,
    active: values.active,
    serviceAreaOverride: false,
  };
}

// ─── Service area ──────────────────────────────────────────────────────────

/** How far the welper travels from the centre, in kilometres. */
export const RADIUS_OPTIONS_KM = [5, 10, 15, 25, 40, 60, 100] as const;
export const RADIUS_DEFAULT_KM = 25;
const KM_PER_MILE = 1.609344;

export interface ServiceAreaFormValues {
  city: string;
  province: string;
  postalCode: string;
  radiusKm: number;
}

/** The nearest offered radius, so a value saved on the web still shows as selected. */
export function nearestRadius(km: number | undefined): number {
  if (!km || !Number.isFinite(km)) return RADIUS_DEFAULT_KM;
  return RADIUS_OPTIONS_KM.reduce((best, option) => (Math.abs(option - km) < Math.abs(best - km) ? option : best));
}

export function serviceAreaToForm(area: ServiceArea | null | undefined): ServiceAreaFormValues {
  const centre = area?.centerAddress;
  const km = area?.radiusKm ?? (area?.radiusMiles ? area.radiusMiles * KM_PER_MILE : undefined);
  return {
    city: (centre?.city ?? "").trim(),
    province: (centre?.stateProvince ?? "").trim().toUpperCase(),
    postalCode: formatPostalCode(centre?.zipPostalCode ?? ""),
    radiusKm: nearestRadius(km),
  };
}

/** Keeps a street the welper entered on the web; the phone form doesn't ask for one. */
export function formToServiceArea(values: ServiceAreaFormValues, previous?: ServiceArea | null): ServiceArea {
  return {
    type: "radius",
    radiusKm: values.radiusKm,
    centerAddress: {
      streetAddress: previous?.centerAddress?.streetAddress ?? "",
      city: values.city.trim().replace(/\s+/g, " "),
      stateProvince: values.province,
      zipPostalCode: formatPostalCode(values.postalCode),
      country: "CA",
    },
  };
}

export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

const KM_PER_DEGREE_LATITUDE = 111.32;

/** Map region that shows the whole travel circle with a margin around it. */
export function regionForRadius(centre: { latitude: number; longitude: number }, radiusKm: number): MapRegion {
  const km = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : RADIUS_DEFAULT_KM;
  const latitudeDelta = ((km * 2) / KM_PER_DEGREE_LATITUDE) * 1.35;
  // A degree of longitude shrinks towards the poles.
  const shrink = Math.max(0.1, Math.cos((centre.latitude * Math.PI) / 180));
  return {
    latitude: centre.latitude,
    longitude: centre.longitude,
    latitudeDelta,
    longitudeDelta: latitudeDelta / shrink,
  };
}

export function isPostalCode(text: string): boolean {
  return /^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(formatPostalCode(text));
}

// ─── Background check ──────────────────────────────────────────────────────

export type BackgroundCheckStep =
  | "notRequired"
  | "passed"
  | "failed"
  | "expired"
  /** Paid; the welper has a link to fill in the check. */
  | "continue"
  /** Paid; the invite went out by email. */
  | "emailSent"
  /** Paid; the invite could not be created yet. */
  | "inviteProblem"
  /** Paid and submitted; waiting on the result. */
  | "inProgress"
  | "unpaid";

export function backgroundCheckStep(status: BackgroundCheckStatusResponse): BackgroundCheckStep {
  const overall = status.backgroundCheckStatus;
  if (!status.required || overall === "Not Required") return "notRequired";
  if (overall === "Passed") return "passed";
  if (overall === "Failed") return "failed";
  if (overall === "Expired") return "expired";
  if (status.paymentStatus !== "paid") return "unpaid";
  if (status.certnApplicantUrl) return "continue";
  if (status.certnInviteSentViaEmail) return "emailSent";
  if (status.certnInviteReady === false || status.failureReason) return "inviteProblem";
  return "inProgress";
}

/** Cents as dollars, e.g. "$49.00" / "49,00 $". */
export function formatCents(cents: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(`${locale}-CA`, { style: "currency", currency: (currency || "CAD").toUpperCase() }).format(
    cents / 100,
  );
}
