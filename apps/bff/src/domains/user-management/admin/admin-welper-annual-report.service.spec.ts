import { Workbook } from "exceljs";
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
    const workbook = new Workbook();
    await workbook.xlsx.load(result.buffer as never);
    expect(result).toMatchObject({
      year: 2026,
      welperCount: 0,
      bookingCount: 0,
    });
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Read me",
      "Welpers",
      "Booking details",
    ]);
    expect(workbook.getWorksheet("Welpers")?.rowCount).toBe(1);
    expect(
      workbook.getWorksheet("Read me")?.getRow(2).getCell(2).text,
    ).toContain("NOT a T4A");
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
    const workbook = new Workbook();
    await workbook.xlsx.load(result.buffer as never);
    const row = workbook.getWorksheet("Welpers")!.getRow(2);
    expect(result).toMatchObject({ welperCount: 1, bookingCount: 2 });
    expect(row.getCell(2).value).toBe("=1+1");
    expect(row.getCell(2).type).toBe(3); // ExcelJS string, never a formula object
    expect(row.getCell(5).value).toBe("+1 0123456789");
    expect(row.getCell(6).value).toBe("Deactivated");
    expect(row.getCell(12).value).toBe(50); // Only released-in-year gross
    expect(row.getCell(13).value).toBe(90); // Only recorded transfers in year
    expect(row.getCell(14).value).toBe(10); // Cumulative, explicitly NOT year-specific
    expect(row.getCell(15).value).toBe(1);
    expect(row.getCell(16).value).toBe(2);
    expect(row.getCell(20).text).toContain("Verify legal name");
    expect(workbook.getWorksheet("Booking details")?.rowCount).toBe(3);
    await service.export("2026", true);
    expect(query.mock.calls[1][1]).toEqual([2026, true]);
  });
});
