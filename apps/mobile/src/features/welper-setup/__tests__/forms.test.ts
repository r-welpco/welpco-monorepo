import type { ServiceCategory, ServiceOffering } from "@welpco/api-client";
import type { BackgroundCheckStatusResponse } from "@welpco/api-client/services/background-check-service";
import {
  backgroundCheckStep,
  EMPTY_OFFERING,
  formToServiceArea,
  isPostalCode,
  nearestRadius,
  regionForRadius,
  offeringPayload,
  offeringToForm,
  serviceAreaToForm,
  subcategoriesOf,
  validateOffering,
} from "../forms";

const category = (id: string, parentId: string | null): ServiceCategory =>
  ({ id, name: id, description: null, parentId, level: parentId ? 2 : 1, displayOrder: 0, isActive: true }) as ServiceCategory;
const CATEGORIES = [category("home", null), category("cleaning", "home"), category("yard", null)];

describe("service form", () => {
  it("requires a category, a description and a rate", () => {
    expect(validateOffering(EMPTY_OFFERING)).toEqual({
      categoryId: "required",
      description: "required",
      rate: "required",
    });
  });

  it("checks the description length and the rate and experience ranges", () => {
    const base = { ...EMPTY_OFFERING, categoryId: "home", description: "Thorough home cleaning", rate: "30" };
    expect(validateOffering(base)).toEqual({});
    expect(validateOffering({ ...base, description: "short" })).toEqual({ description: "tooShort" });
    expect(validateOffering({ ...base, rate: "0" })).toEqual({ rate: "rateRange" });
    expect(validateOffering({ ...base, rate: "1001" })).toEqual({ rate: "rateRange" });
    expect(validateOffering({ ...base, rate: "abc" })).toEqual({ rate: "rateRange" });
    expect(validateOffering({ ...base, experience: "51" })).toEqual({ experience: "experienceRange" });
    expect(validateOffering({ ...base, experience: "2.5" })).toEqual({ experience: "experienceRange" });
  });

  it("accepts a comma as the decimal separator and rounds to cents", () => {
    const payload = offeringPayload({ ...EMPTY_OFFERING, categoryId: "home", description: " Cleaning ", rate: "32,456" });
    expect(payload.hourlyRate).toBe(32.46);
    expect(payload.description).toBe("Cleaning");
    expect(payload.experienceYears).toBe(0);
  });

  it("turns an offering saved on a sub-category into main category plus sub-category", () => {
    const offering = { categoryId: "cleaning", subcategoryIds: [], description: "x", hourlyRate: "30.00", experienceYears: 2, active: false } as unknown as ServiceOffering;
    expect(offeringToForm(offering, CATEGORIES)).toMatchObject({
      categoryId: "home",
      subcategoryIds: ["cleaning"],
      rate: "30",
      experience: "2",
      active: false,
    });
    expect(subcategoriesOf(CATEGORIES, "home").map((c) => c.id)).toEqual(["cleaning"]);
  });
});

describe("service area form", () => {
  it("defaults to 25 km and snaps a saved radius to the nearest choice", () => {
    expect(nearestRadius(undefined)).toBe(25);
    expect(nearestRadius(12)).toBe(10);
    expect(nearestRadius(5000)).toBe(100);
  });

  it("reads a saved area, including one stored in miles", () => {
    expect(
      serviceAreaToForm({ type: "radius", radiusMiles: 15, centerAddress: { streetAddress: "1 Main", city: " Laval ", stateProvince: "qc", zipPostalCode: "h7n1a1" } }),
    ).toEqual({ city: "Laval", province: "QC", postalCode: "H7N 1A1", radiusKm: 25 });
  });

  it("keeps a street entered on the web when saving from the phone", () => {
    const saved = formToServiceArea(
      { city: "Laval", province: "QC", postalCode: "h7n1a1", radiusKm: 40 },
      { type: "radius", centerAddress: { streetAddress: "1 Main", city: "x", stateProvince: "QC", zipPostalCode: "H7N 1A1" } },
    );
    expect(saved).toEqual({
      type: "radius",
      radiusKm: 40,
      centerAddress: { streetAddress: "1 Main", city: "Laval", stateProvince: "QC", zipPostalCode: "H7N 1A1", country: "CA" },
    });
  });

  it("recognises Canadian postal codes", () => {
    expect(isPostalCode("h7n1a1")).toBe(true);
    expect(isPostalCode("H7N 1A")).toBe(false);
    expect(isPostalCode("12345")).toBe(false);
  });
});

describe("background check step", () => {
  const status = (overrides: Partial<BackgroundCheckStatusResponse>): BackgroundCheckStatusResponse => ({
    required: true,
    pricing: { listPriceCents: 4900, promoPriceCents: 0, promoEnabled: false, chargePriceCents: 4900, currency: "cad" },
    paymentStatus: null,
    certnStatus: null,
    certnApplicantUrl: null,
    failureReason: null,
    backgroundCheckStatus: "Pending",
    signupStepComplete: false,
    ...overrides,
  });

  it("follows the check from unpaid to a result", () => {
    expect(backgroundCheckStep(status({ required: false }))).toBe("notRequired");
    expect(backgroundCheckStep(status({}))).toBe("unpaid");
    expect(backgroundCheckStep(status({ paymentStatus: "failed" }))).toBe("unpaid");
    expect(backgroundCheckStep(status({ paymentStatus: "paid", certnApplicantUrl: "https://certn.example/a" }))).toBe("continue");
    expect(backgroundCheckStep(status({ paymentStatus: "paid", certnInviteSentViaEmail: true }))).toBe("emailSent");
    expect(backgroundCheckStep(status({ paymentStatus: "paid", certnInviteReady: false }))).toBe("inviteProblem");
    expect(backgroundCheckStep(status({ paymentStatus: "paid", backgroundCheckStatus: "In Progress" }))).toBe("inProgress");
    expect(backgroundCheckStep(status({ paymentStatus: "paid", backgroundCheckStatus: "Passed" }))).toBe("passed");
    expect(backgroundCheckStep(status({ paymentStatus: "paid", backgroundCheckStatus: "Failed" }))).toBe("failed");
    expect(backgroundCheckStep(status({ backgroundCheckStatus: "Expired" }))).toBe("expired");
  });
});

describe("regionForRadius", () => {
  const montreal = { latitude: 45.5, longitude: -73.57 };

  it("centres on the point and fits the whole circle with a margin", () => {
    const region = regionForRadius(montreal, 25);
    expect(region.latitude).toBe(45.5);
    expect(region.longitude).toBe(-73.57);
    // 50 km of diameter is about 0.45° of latitude; the region is wider than that.
    expect(region.latitudeDelta).toBeGreaterThan(0.45);
    expect(region.latitudeDelta).toBeLessThan(0.75);
    // Longitude degrees are shorter at this latitude, so more of them are needed.
    expect(region.longitudeDelta).toBeGreaterThan(region.latitudeDelta);
  });

  it("grows with the radius and falls back to the default for a bad one", () => {
    expect(regionForRadius(montreal, 100).latitudeDelta).toBeGreaterThan(regionForRadius(montreal, 25).latitudeDelta);
    expect(regionForRadius(montreal, Number.NaN)).toEqual(regionForRadius(montreal, 25));
  });
});
