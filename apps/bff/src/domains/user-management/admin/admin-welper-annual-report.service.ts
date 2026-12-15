import { BadRequestException, Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import writeExcelFile, { type Row } from "write-excel-file/node";
import { meta } from "write-excel-file/features";
import type { PhoneNumber } from "../../../common/types";

interface ReportLine {
  welperId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: PhoneNumber | null;
  accountStatus: string | null;
  stripeAccountId: string | null;
  country: string | null;
  province: string | null;
  city: string | null;
  bookingId: string;
  ledgerStatus: string;
  releasedAt: Date;
  batchId: string | null;
  batchExecutedAt: Date | null;
  transferId: string | null;
  grossCents: number;
  refundCents: number;
  netCents: number;
  recoveredCents: string | null;
  requiredRecoveryCents: string | null;
  releasedInYear: boolean;
  transferredInYear: boolean;
}

@Injectable()
export class AdminWelperAnnualReportService {
  constructor(private readonly db: DataSource) {}

  async export(yearRaw: string | undefined, activeOnly = false) {
    const currentYear = Number(
      new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        timeZone: "America/Toronto",
      }).format(new Date()),
    );
    const year = yearRaw === undefined ? currentYear : Number(yearRaw);
    if (
      (yearRaw !== undefined && !/^\d{4}$/.test(yearRaw)) ||
      !Number.isInteger(year) ||
      year < 2000 ||
      year > currentYear
    ) {
      throw new BadRequestException(
        `Year must be between 2000 and ${currentYear}`,
      );
    }
    // Two explicit cohorts: customer payment release year and recorded batch execution year.
    // Never substitute a service date or planned payout date for an actual payment date.
    const lines: ReportLine[] = await this.db.query(
      `
      WITH bounds AS (
        SELECT make_timestamptz($1::int, 1, 1, 0, 0, 0, 'America/Toronto') AS start_at,
               make_timestamptz($1::int + 1, 1, 1, 0, 0, 0, 'America/Toronto') AS end_at
      ), recoveries AS (
        SELECT booking_id, SUM(recovered_cents) AS recovered, SUM(required_reversal_cents) AS required
        FROM payment_recovery_tasks GROUP BY booking_id
      )
      SELECT l.welper_id AS "welperId", p.first_name AS "firstName", p.last_name AS "lastName",
        u.email, u.status::text AS "accountStatus", p.phone_number AS phone,
        p.stripe_connect_account_id AS "stripeAccountId", p.country_code AS country,
        p.province_code AS province, p.service_area_city AS city,
        l.booking_id AS "bookingId", l.status AS "ledgerStatus", l.payment_released_at AS "releasedAt",
        l.payout_batch_id AS "batchId", b.executed_at AS "batchExecutedAt", l.stripe_transfer_id AS "transferId",
        l.welper_gross_cents AS "grossCents", l.welper_refund_cents AS "refundCents", l.welper_net_cents AS "netCents",
        r.recovered AS "recoveredCents", r.required AS "requiredRecoveryCents",
        (l.payment_released_at >= start_at AND l.payment_released_at < end_at) AS "releasedInYear",
        COALESCE(l.status = 'transferred' AND b.executed_at >= start_at AND b.executed_at < end_at, false) AS "transferredInYear"
      FROM welper_payout_ledger l
      LEFT JOIN user_accounts u ON u.id = l.welper_id
      LEFT JOIN welper_profiles p ON p.welper_id = l.welper_id
      LEFT JOIN payout_batches b ON b.id = l.payout_batch_id
      LEFT JOIN recoveries r ON r.booking_id = l.booking_id
      CROSS JOIN bounds
      WHERE ((l.payment_released_at >= start_at AND l.payment_released_at < end_at)
        OR (l.status = 'transferred' AND b.executed_at >= start_at AND b.executed_at < end_at))
        AND (NOT $2::boolean OR u.status::text = 'Active')
      ORDER BY p.last_name NULLS LAST, p.first_name NULLS LAST, l.welper_id, l.payment_released_at, l.booking_id
      LIMIT 50001`,
      [year, activeOnly],
    );
    if (lines.length > 50000)
      throw new BadRequestException(
        "Report exceeds 50,000 booking lines; contact support for a larger export.",
      );

    const explanations = [
      [
        "Report",
        `Welper annual records ${year}. Administrative supporting data, NOT a T4A or a filing-ready tax calculation.`,
      ],
      ["Generated UTC", new Date().toISOString()],
      [
        "Population",
        activeOnly
          ? "Currently active accounts only. This filter can omit recipients requiring tax reporting."
          : "All account statuses, including inactive and missing accounts, with records in either date cohort.",
      ],
      [
        "Released earnings",
        "Original Welper gross for customer payments released in the selected Toronto calendar year. This is NOT proof the Welper was paid in that year.",
      ],
      [
        "Recorded transfers",
        "Welper net amounts on transferred ledger lines, grouped by CURRENT recorded batch execution date in Toronto time. Before subsequent transfer recoveries.",
      ],
      [
        "Date reconciliation",
        "Batch execution can change on retries and is NOT the individual Stripe transfer or bank payout date. Reconcile actual payment dates with Stripe before filing. No Stripe calls are made by this report.",
      ],
      [
        "Refunds and recoveries",
        "Current cumulative ledger refund shares and recovery-task amounts as of export, limited to included bookings. NOT adjustments restricted to the selected year. Do not automatically subtract these from a tax amount.",
      ],
      [
        "Recipient identity",
        "Names and contact details come from current profiles, not verified tax identities or historical snapshots. Full legal recipient name, mailing address and SIN/business tax identifier must be obtained/verified separately.",
      ],
      [
        "Location",
        "Country, province and city describe the service area. They are NOT a mailing address. No DOB, bank or card information is exported.",
      ],
      [
        "Accounting review",
        "Confirm payer obligations, reportable amounts, refund timing and any reporting threshold with the issuing company. No threshold filter is applied.",
      ],
    ];
    const notes: Row[] = [
      headerRow(["Item", "Explanation"]),
      ...explanations.map(([item, note]): Row => [
        { value: item, height: 45 },
        { value: note, wrap: true, alignVertical: "top" },
      ]),
    ];

    const summary: CellValue[][] = [];
    const headers = [
      "Welper ID",
      "Profile first name",
      "Profile last name",
      "Email",
      "Phone",
      "Current account status",
      "Stripe account ID",
      "Service area country",
      "Service area province",
      "Service area city",
      "Included bookings",
      "Released gross CAD",
      "Recorded transfers CAD before recoveries",
      "Current ledger refund share CAD",
      "Current recovered CAD",
      "Current required recovery CAD",
      "Verified legal name",
      "Mailing address",
      "SIN or business tax ID",
      "Review required",
    ];
    summary.push(headers);
    const grouped = new Map<
      string,
      {
        first: ReportLine;
        count: number;
        gross: number;
        transferred: number;
        refunds: number;
        recovered: number;
        required: number;
      }
    >();
    const details: CellValue[][] = [];
    details.push([
      "Welper ID",
      "Booking ID",
      "Ledger status",
      "Customer payment released UTC",
      "Batch ID",
      "Current batch executed UTC",
      "Stripe transfer ID",
      "Released in year",
      "Recorded transfer in year",
      "Welper gross CAD",
      "Current refund share CAD",
      "Ledger net CAD",
      "Current recovered CAD",
      "Current required recovery CAD",
    ]);
    const iso = (date: Date | null) =>
      date ? new Date(date).toISOString() : "";
    for (const line of lines) {
      const row = grouped.get(line.welperId) ?? {
        first: line,
        count: 0,
        gross: 0,
        transferred: 0,
        refunds: 0,
        recovered: 0,
        required: 0,
      };
      row.count++;
      row.gross += line.releasedInYear ? Number(line.grossCents) : 0;
      row.transferred += line.transferredInYear ? Number(line.netCents) : 0;
      row.refunds += Number(line.refundCents);
      row.recovered += Number(line.recoveredCents ?? 0);
      row.required += Number(line.requiredRecoveryCents ?? 0);
      grouped.set(line.welperId, row);
      details.push([
        line.welperId,
        line.bookingId,
        line.ledgerStatus,
        iso(line.releasedAt),
        line.batchId ?? "",
        iso(line.batchExecutedAt),
        line.transferId ?? "",
        line.releasedInYear,
        line.transferredInYear,
        line.grossCents / 100,
        line.refundCents / 100,
        line.netCents / 100,
        Number(line.recoveredCents ?? 0) / 100,
        Number(line.requiredRecoveryCents ?? 0) / 100,
      ]);
    }
    for (const {
      first: p,
      count,
      gross,
      transferred,
      refunds,
      recovered,
      required,
    } of grouped.values()) {
      // Strings stay literal Excel string cells (never formulas), including names starting with '='.
      summary.push([
        p.welperId,
        p.firstName ?? "",
        p.lastName ?? "",
        p.email ?? "",
        p.phone?.formatted ||
          [p.phone?.countryCode, p.phone?.number].filter(Boolean).join(" "),
        p.accountStatus ?? "Missing account",
        p.stripeAccountId ?? "",
        p.country ?? "",
        p.province ?? "",
        p.city ?? "",
        count,
        gross / 100,
        transferred / 100,
        refunds / 100,
        recovered / 100,
        required / 100,
        "",
        "",
        "",
        "Verify legal name; obtain mailing address and SIN/business tax ID; reconcile payment dates and adjustments.",
      ]);
    }
    const file = writeExcelFile(
      [
        { sheet: "Read me", data: notes, columns: [{ width: 28 }, { width: 115 }] },
        tableSheet("Welpers", summary, [12, 13, 14, 15, 16]),
        tableSheet("Booking details", details, [10, 11, 12, 13, 14]),
      ],
      { features: [meta({ creator: "Welpco" })] },
    );
    return {
      year,
      welperCount: grouped.size,
      bookingCount: lines.length,
      buffer: await file.toBuffer(),
    };
  }
}

type CellValue = string | number | boolean;

/** White bold text on the brand green, as on every sheet's first row. */
function headerRow(titles: CellValue[]): Row {
  return titles.map((value) => ({
    value,
    fontWeight: "bold" as const,
    textColor: "#FFFFFF",
    backgroundColor: "#00553D",
    wrap: true,
    alignVertical: "center" as const,
    height: 45,
  }));
}

/** A filterable table with a frozen header; `moneyColumns` are 1-based and shown with two decimals. */
function tableSheet(sheet: string, rows: CellValue[][], moneyColumns: number[]) {
  const [titles, ...body] = rows;
  return {
    sheet,
    data: [
      headerRow(titles),
      ...body.map((row): Row =>
        row.map((value, index) =>
          typeof value === "number" && moneyColumns.includes(index + 1)
            ? { value, format: "#,##0.00" }
            : value,
        ),
      ),
    ],
    columns: titles.map((_, index) => ({ width: index === 0 ? 38 : 24 })),
    stickyRowsCount: 1,
    autoFilter: {
      from: { row: 1, column: 1 },
      to: { row: rows.length, column: titles.length },
    },
  };
}
