import readExcelFile from "read-excel-file/node";
import { DataSource } from "typeorm";
import { AdminWelperAnnualReportService } from "./admin-welper-annual-report.service";

describe("AdminWelperAnnualReportService", () => {
  const query = jest.fn();
  const service = new AdminWelperAnnualReportService({
    query,
  } as unknown as DataSource);
  beforeEach(() => {
    query.mockReset().mockResolvedValue([]);
    jest
      .useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "setTimeout"] })
      .setSystemTime(new Date("2026-11-19T12:00:00Z"));
  });
  afterEach(() => jest.useRealTimers());

  it.each(["2026oops", "2026.0", "", "1999", "2027", "2026 OR 1=1"])(
    "rejects invalid year %s before querying",
    async (year) => {
      await expect(service.export(year)).rejects.toThrow("Year must");
      expect(query).not.toHaveBeenCalled();
    },
  );

  it("exports an empty real XLSX with headers and explicit limitations", async () => {
    const result = await service.export(undefined);
    const sheets = await readExcelFile(result.buffer);
    const rowsOf = (name: string) =>
      sheets.find((sheet) => sheet.sheet === name)!.data;
    expect(result).toMatchObject({
      year: 2026,
      welperCount: 0,
      bookingCount: 0,
    });
    expect(sheets.map((sheet) => sheet.sheet)).toEqual([
      "Read me",
      "Welpers",
      "Booking details",
    ]);
    expect(rowsOf("Welpers")).toHaveLength(1);
    expect(rowsOf("Read me")[1][1]).toContain("NOT a T4A");
    expect(query.mock.calls[0][1]).toEqual([2026, false]);
    expect(query.mock.calls[0][0]).toContain("'America/Toronto'");
    expect(query.mock.calls[0][0]).toContain(
      "NOT $2::boolean OR u.status::text = 'Active'",
    );
  });

  it("keeps inactive Welpers, separates date cohorts and writes untrusted text as strings, not formulas", async () => {
    const base = {
      welperId: "w1",
      firstName: "=1+1",
      lastName: "Example",
      email: "a@example.test",
      phone: { countryCode: "+1", number: "0123456789" },
      accountStatus: "Deactivated",
      stripeAccountId: "acct_test",
      country: "CA",
      province: "QC",
      city: "Montreal",
      ledgerStatus: "transferred",
      releasedAt: new Date("2025-12-20T12:00:00Z"),
      batchId: "batch",
      batchExecutedAt: new Date("2026-01-05T12:00:00Z"),
      transferId: "tr_test",
      grossCents: 10000,
      refundCents: 1000,
      netCents: 9000,
      recoveredCents: "100",
      requiredRecoveryCents: "200",
      releasedInYear: false,
      transferredInYear: true,
    };
    query.mockResolvedValue([
      { ...base, bookingId: "b1" },
      {
        ...base,
        bookingId: "b2",
        releasedInYear: true,
        transferredInYear: false,
        grossCents: 5000,
        netCents: 5000,
        refundCents: 0,
        recoveredCents: null,
        requiredRecoveryCents: null,
      },
    ]);
    const result = await service.export("2026");
    const sheets = await readExcelFile(result.buffer);
    const rowsOf = (name: string) =>
      sheets.find((sheet) => sheet.sheet === name)!.data;
    const row = rowsOf("Welpers")[1];
    expect(result).toMatchObject({ welperCount: 1, bookingCount: 2 });
    expect(row[1]).toBe("=1+1"); // The literal text: a formula cell would read back as its result
    expect(row[4]).toBe("+1 0123456789");
    expect(row[5]).toBe("Deactivated");
    expect(row[11]).toBe(50); // Only released-in-year gross
    expect(row[12]).toBe(90); // Only recorded transfers in year
    expect(row[13]).toBe(10); // Cumulative, explicitly NOT year-specific
    expect(row[14]).toBe(1);
    expect(row[15]).toBe(2);
    expect(row[19]).toContain("Verify legal name");
    expect(rowsOf("Booking details")).toHaveLength(3);
    await service.export("2026", true);
    expect(query.mock.calls[1][1]).toEqual([2026, true]);
  });
});
