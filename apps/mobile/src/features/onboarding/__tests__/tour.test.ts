import { isLastStep, pageForOffset, TOUR_ART, TOUR_STEPS } from "../tour";

describe("tour", () => {
  it("has art for every step", () => {
    for (const step of TOUR_STEPS) expect(TOUR_ART[step]).toBeDefined();
  });

  it("knows the last step", () => {
    expect(isLastStep(0)).toBe(false);
    expect(isLastStep(TOUR_STEPS.length - 2)).toBe(false);
    expect(isLastStep(TOUR_STEPS.length - 1)).toBe(true);
  });

  it("maps a scroll offset to a page, clamped to the steps", () => {
    expect(pageForOffset(0, 390)).toBe(0);
    expect(pageForOffset(390, 390)).toBe(1);
    expect(pageForOffset(600, 390)).toBe(2);
    expect(pageForOffset(-50, 390)).toBe(0);
    expect(pageForOffset(99999, 390)).toBe(TOUR_STEPS.length - 1);
    expect(pageForOffset(390, 0)).toBe(0);
  });
});
