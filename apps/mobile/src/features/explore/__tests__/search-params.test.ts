import { ApiClientError } from "@welpco/api-client";
import {
  appliedFilters,
  buildSearchParams,
  countActiveFilters,
  DEFAULT_FILTERS,
  isPostalCodeError,
  nextSearchPage,
  parseSearchRouteParams,
  priceBounds,
  SEARCH_PAGE_SIZE,
  timeWindowError,
  withoutFilter,
} from "../search-params";
import type { SearchLocation } from "../location-store";

const postal: SearchLocation = { source: "postal", postalCode: "H2X 1Y4" };
const device: SearchLocation = { source: "device", latitude: 45.5, longitude: -73.6, postalCode: "H2X 1Y4" };

describe("buildSearchParams", () => {
  it("needs a search centre", () => {
    expect(buildSearchParams({ location: null, filters: DEFAULT_FILTERS })).toBeNull();
  });

  it("searches by postal code with the CA country hint", () => {
    expect(buildSearchParams({ location: postal, filters: DEFAULT_FILTERS })).toEqual({
      postalCode: "H2X 1Y4",
      countryCode: "CA",
      sort: "relevance",
      limit: SEARCH_PAGE_SIZE,
    });
  });

  it("searches by coordinates only for a device location (the postal code is just a label)", () => {
    const params = buildSearchParams({ location: device, filters: DEFAULT_FILTERS });
    expect(params).toMatchObject({ latitude: 45.5, longitude: -73.6 });
    expect(params).not.toHaveProperty("postalCode");
  });

  it("maps keyword, category and filters, dropping empty values", () => {
    const params = buildSearchParams({
      location: postal,
      q: "  dog walk ",
      categoryId: "cat-1",
      filters: { ...DEFAULT_FILTERS, price: "30to50", minRating: 4.5, verifiedOnly: true, sort: "price" },
    });
    expect(params).toEqual({
      postalCode: "H2X 1Y4",
      countryCode: "CA",
      q: "dog walk",
      categoryId: "cat-1",
      minPrice: 30,
      maxPrice: 50,
      minRating: 4.5,
      verifiedOnly: true,
      sort: "price",
      limit: 12,
    });
    expect(buildSearchParams({ location: postal, q: "   ", categoryId: "", filters: DEFAULT_FILTERS })).not.toHaveProperty("q");
  });

  it("uses open-ended price bounds", () => {
    expect(priceBounds("any")).toEqual({ min: undefined, max: undefined });
    expect(priceBounds("under30")).toEqual({ min: undefined, max: 30 });
    expect(priceBounds("80plus")).toEqual({ min: 80, max: undefined });
  });
});

describe("countActiveFilters", () => {
  it("counts price, rating and verified, not sort", () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0);
    expect(countActiveFilters({ ...DEFAULT_FILTERS, sort: "distance" })).toBe(0);
    expect(countActiveFilters({ ...DEFAULT_FILTERS, price: "under30", minRating: 4, verifiedOnly: true, sort: "price" })).toBe(3);
    expect(countActiveFilters({ ...DEFAULT_FILTERS, minRating: 5 })).toBe(1);
  });
});

describe("nextSearchPage", () => {
  it("advances until every result is loaded", () => {
    expect(nextSearchPage({ items: new Array(12).fill({}), total: 30, page: 1, limit: 12 })).toBe(2);
    expect(nextSearchPage({ items: new Array(6).fill({}), total: 30, page: 3, limit: 12 })).toBeUndefined();
    expect(nextSearchPage({ items: [], total: 30, page: 2, limit: 12 })).toBeUndefined();
  });
});

describe("parseSearchRouteParams", () => {
  it("reads q and categoryId, first value wins", () => {
    expect(parseSearchRouteParams({ q: " plumber ", categoryId: ["a", "b"] })).toEqual({ q: "plumber", categoryId: "a" });
    expect(parseSearchRouteParams({})).toEqual({ q: "", categoryId: null });
    expect(parseSearchRouteParams({ categoryId: "  " })).toEqual({ q: "", categoryId: null });
  });
});

describe("isPostalCodeError", () => {
  it("treats 400 and 503 GEOCODING_API_DISABLED as postal-code errors when searching by postal code", () => {
    expect(isPostalCodeError(new ApiClientError("bad", 400), postal)).toBe(true);
    expect(isPostalCodeError(new ApiClientError("off", 503, "GEOCODING_API_DISABLED"), postal)).toBe(true);
    expect(isPostalCodeError(new ApiClientError("down", 503), postal)).toBe(false);
    expect(isPostalCodeError(new ApiClientError("bad", 400), device)).toBe(false);
    expect(isPostalCodeError(new Error("x"), postal)).toBe(false);
  });
});

describe("date and time filters", () => {
  const on = (extra: Partial<typeof DEFAULT_FILTERS>) =>
    buildSearchParams({ location: postal, filters: { ...DEFAULT_FILTERS, ...extra } });

  it("sends the date alone", () => {
    const params = on({ date: "2026-12-07" });
    expect(params).toMatchObject({ date: "2026-12-07" });
    expect(params).not.toHaveProperty("startTime");
  });

  it("sends a complete window with its date", () => {
    expect(on({ date: "2026-12-07", startTime: "09:00", endTime: "11:00" })).toMatchObject({
      date: "2026-12-07",
      startTime: "09:00",
      endTime: "11:00",
    });
  });

  it("drops times without a date, and half or reversed windows", () => {
    expect(on({ startTime: "09:00", endTime: "11:00" })).not.toHaveProperty("startTime");
    expect(on({ date: "2026-12-07", startTime: "09:00" })).not.toHaveProperty("startTime");
    expect(on({ date: "2026-12-07", startTime: "11:00", endTime: "09:00" })).not.toHaveProperty("endTime");
  });

  it("counts the date as one active filter", () => {
    expect(countActiveFilters({ ...DEFAULT_FILTERS, date: "2026-12-07", startTime: "09:00", endTime: "11:00" })).toBe(1);
  });

  it("explains a window that can't be searched", () => {
    expect(timeWindowError({ startTime: null, endTime: null })).toBeNull();
    expect(timeWindowError({ startTime: "09:00", endTime: null })).toBe("incomplete");
    expect(timeWindowError({ startTime: "11:00", endTime: "09:00" })).toBe("order");
    expect(timeWindowError({ startTime: "09:00", endTime: "11:00" })).toBeNull();
  });
});

describe("applied filter chips", () => {
  const on = { ...DEFAULT_FILTERS, date: "2026-12-10", startTime: "09:00", endTime: "11:00", price: "30to50", minRating: 4.5, verifiedOnly: true } as const;

  it("lists the narrowing filters that are on, and never the sort", () => {
    expect(appliedFilters(DEFAULT_FILTERS)).toEqual([]);
    expect(appliedFilters({ ...DEFAULT_FILTERS, sort: "distance" })).toEqual([]);
    expect(appliedFilters(on)).toEqual(["date", "price", "minRating", "verifiedOnly"]);
  });

  it("removes one filter at a time, the date with its time window", () => {
    expect(withoutFilter(on, "date")).toMatchObject({ date: null, startTime: null, endTime: null, price: "30to50" });
    expect(withoutFilter(on, "price").price).toBe("any");
    expect(withoutFilter(on, "minRating").minRating).toBeNull();
    expect(withoutFilter(on, "verifiedOnly").verifiedOnly).toBe(false);
    expect(appliedFilters((["date", "price", "minRating", "verifiedOnly"] as const).reduce(withoutFilter, on))).toEqual([]);
  });
});
