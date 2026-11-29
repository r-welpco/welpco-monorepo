import {
  getSearchLocation,
  labelDeviceLocation,
  normalizePostalCode,
  forgetHomeSearchLocation,
  resetSearchLocationStore,
  searchLocationLabel,
  seedSearchLocation,
  setSearchLocation,
  subscribeSearchLocation,
} from "../location-store";

beforeEach(() => resetSearchLocationStore());

describe("normalizePostalCode", () => {
  it.each([
    ["h2x1y4", "H2X 1Y4"],
    [" H2X 1Y4 ", "H2X 1Y4"],
    ["h2x-1y4", "H2X 1Y4"],
    ["m5v  3l9", "M5V 3L9"],
  ])("normalizes %p", (input, expected) => {
    expect(normalizePostalCode(input)).toBe(expected);
  });

  it.each(["", "12345", "H2X1Y", "H2X 1Y44", null, undefined])("rejects %p", (input) => {
    expect(normalizePostalCode(input)).toBeNull();
  });
});

describe("search location store", () => {
  it("notifies subscribers on change and stops after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeSearchLocation(listener);
    setSearchLocation({ source: "postal", postalCode: "H2X 1Y4" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getSearchLocation()).toEqual({ source: "postal", postalCode: "H2X 1Y4" });
    unsubscribe();
    setSearchLocation(null);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("seeds a default only when nothing was ever chosen", () => {
    seedSearchLocation({ source: "postal", postalCode: "H2X 1Y4", fromHome: true });
    expect(getSearchLocation()).toMatchObject({ postalCode: "H2X 1Y4" });

    setSearchLocation(null);
    seedSearchLocation({ source: "postal", postalCode: "M5V 3L9", fromHome: true });
    expect(getSearchLocation()).toBeNull();
  });

  it("labels the device location only if it is still current", () => {
    setSearchLocation({ source: "device", latitude: 45.5, longitude: -73.6, postalCode: null });
    labelDeviceLocation(1, 2, "A1A 1A1");
    expect(searchLocationLabel(getSearchLocation())).toBeNull();
    labelDeviceLocation(45.5, -73.6, "H2X 1Y4");
    expect(searchLocationLabel(getSearchLocation())).toBe("H2X 1Y4");
  });
});

describe("forgetHomeSearchLocation", () => {
  it("drops a location that came from the account's home address", () => {
    seedSearchLocation({ source: "postal", postalCode: "H2X 1Y4", fromHome: true });
    forgetHomeSearchLocation();
    expect(getSearchLocation()).toBeNull();
    // The next account's home address can seed again.
    seedSearchLocation({ source: "postal", postalCode: "M5V 2T6", fromHome: true });
    expect(getSearchLocation()).toEqual({ source: "postal", postalCode: "M5V 2T6", fromHome: true });
  });

  it("keeps a location the person picked", () => {
    setSearchLocation({ source: "postal", postalCode: "H2X 1Y4" });
    forgetHomeSearchLocation();
    expect(getSearchLocation()).toEqual({ source: "postal", postalCode: "H2X 1Y4" });
  });
});
