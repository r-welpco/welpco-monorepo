import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const OPERATIONS_REPORTS = [
  'revenue',
  'booking-funnel',
  'welper-onboarding',
  'welper-reliability',
  'supply-demand',
] as const;
export type OperationsReportKey = (typeof OPERATIONS_REPORTS)[number];

export type ReportCell = string | number | boolean | null;
export interface ReportColumn {
  key: string;
  label: string;
  /** `money` values are cents. Defaults to text. */
  format?: 'text' | 'int' | 'money' | 'percent' | 'decimal';
}
export interface ReportTable {
  title: string;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  /** Column totals, when summing makes sense. */
  totals?: Record<string, number>;
  /** True when the row limit cut the list short. */
  truncated?: boolean;
}
export interface OperationsReport {
  report: OperationsReportKey;
  title: string;
  from: string;
  to: string;
  generatedAt: string;
  notes: string[];
  tables: ReportTable[];
}

const TZ = 'America/Toronto';
const ROW_LIMIT = 1000;
const FUNNEL_GROUPS = ['week', 'category', 'city'] as const;
type FunnelGroup = (typeof FUNNEL_GROUPS)[number];

/** `[from, to]` as Toronto calendar days, inclusive. */
const BOUNDS = `bounds AS (
  SELECT ($1::date)::timestamp AT TIME ZONE '${TZ}' AS start_at,
         (($2::date) + 1)::timestamp AT TIME ZONE '${TZ}' AS end_at
)`;
const cityOf = (expr: string) => `COALESCE(NULLIF(initcap(trim(${expr})), ''), 'Unknown')`;
const DONE = `('completed', 'payment_released')`;

function torontoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );
}

function shiftDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sumColumns(rows: Record<string, ReportCell>[], keys: string[]): Record<string, number> {
  return Object.fromEntries(keys.map((key) => [key, rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0)]));
}

/**
 * Operational reports for the admin app, straight from the database. Every
 * report takes a Toronto date range and returns plain tables, so the admin
 * page and its CSV download need no per-report code.
 */
@Injectable()
export class AdminOperationsReportsService {
  constructor(private readonly db: DataSource) {}

  async get(
    report: string,
    query: { from?: string; to?: string; groupBy?: string },
  ): Promise<OperationsReport> {
    if (!OPERATIONS_REPORTS.includes(report as OperationsReportKey)) {
      throw new NotFoundException(`Unknown report "${report}"`);
    }
    const key = report as OperationsReportKey;
    const to = query.to || torontoToday();
    const from = query.from || shiftDays(to, -89);
    for (const day of [from, to]) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) {
        throw new BadRequestException('Dates must be YYYY-MM-DD');
      }
    }
    if (from > to) throw new BadRequestException('"from" must not be after "to"');

    const built = await {
      revenue: () => this.revenue(from, to),
      'booking-funnel': () => this.bookingFunnel(from, to, query.groupBy),
      'welper-onboarding': () => this.welperOnboarding(from, to),
      'welper-reliability': () => this.welperReliability(from, to),
      'supply-demand': () => this.supplyDemand(from, to),
    }[key]();
    return { report: key, from, to, generatedAt: new Date().toISOString(), ...built };
  }

  private async revenue(from: string, to: string) {
    const rows: Record<string, ReportCell>[] = await this.db.query(
      `WITH ${BOUNDS}, refunds AS (
         SELECT booking_id, SUM(amount_cents) AS refunded
         FROM booking_refunds WHERE succeeded_at IS NOT NULL GROUP BY booking_id
       )
       SELECT to_char(date_trunc('month', l.payment_released_at AT TIME ZONE '${TZ}'), 'YYYY-MM') AS month,
         COUNT(*)::int AS bookings,
         SUM(COALESCE(l.original_subtotal_cents, l.customer_subtotal_cents))::int AS "listSubtotal",
         SUM(l.discount_cents)::int AS discounts,
         SUM(l.customer_subtotal_cents)::int AS subtotal,
         SUM(l.customer_tax_cents)::int AS tax,
         SUM(l.customer_total_cents)::int AS "customerTotal",
         SUM(l.welper_net_cents)::int AS "welperNet",
         SUM(l.platform_gross_cents)::int AS "platformGross",
         SUM(COALESCE(l.stripe_fee_cents, 0))::int AS "stripeFees",
         SUM(l.platform_gross_cents - COALESCE(l.stripe_fee_cents, 0))::int AS "platformNet",
         COALESCE(SUM(r.refunded), 0)::int AS "customerRefunds"
       FROM welper_payout_ledger l
       LEFT JOIN refunds r ON r.booking_id = l.booking_id
       CROSS JOIN bounds
       WHERE l.payment_released_at >= start_at AND l.payment_released_at < end_at
       GROUP BY 1 ORDER BY 1`,
      [from, to],
    );
    const money = [
      ['listSubtotal', 'Subtotal before discounts'],
      ['discounts', 'Discounts'],
      ['subtotal', 'Subtotal charged'],
      ['tax', 'Tax collected'],
      ['customerTotal', 'Customer total'],
      ['welperNet', 'Welper earnings (net)'],
      ['platformGross', 'Commission'],
      ['stripeFees', 'Stripe fees'],
      ['platformNet', 'Commission after Stripe fees'],
      ['customerRefunds', 'Refunds to customers'],
    ];
    return {
      title: 'Revenue and tax summary',
      notes: [
        'One row per month, by the date the customer payment was released (Toronto time).',
        'Amounts are as recorded in the payout ledger. Refunds are the total refunded to date on those bookings, not only refunds made in that month.',
        'Supporting figures for accounting review, not a tax filing.',
      ],
      tables: [
        {
          title: 'By month',
          columns: [
            { key: 'month', label: 'Month' },
            { key: 'bookings', label: 'Paid bookings', format: 'int' as const },
            ...money.map(([key, label]) => ({ key, label, format: 'money' as const })),
          ],
          rows,
          totals: sumColumns(rows, ['bookings', ...money.map(([key]) => key)]),
        },
      ],
    };
  }

  private async bookingFunnel(from: string, to: string, groupByRaw?: string) {
    const groupBy: FunnelGroup = FUNNEL_GROUPS.includes(groupByRaw as FunnelGroup) ? (groupByRaw as FunnelGroup) : 'week';
    const group = {
      week: `to_char(date_trunc('week', b.created_at AT TIME ZONE '${TZ}'), 'YYYY-MM-DD')`,
      category: `COALESCE(pc.name, c.name, 'Unknown')`,
      city: cityOf(`b.address->>'city'`),
    }[groupBy];
    const rows: Record<string, ReportCell>[] = await this.db.query(
      `WITH ${BOUNDS}
       SELECT ${group} AS "group",
         COUNT(*)::int AS requests,
         COUNT(*) FILTER (WHERE b.accepted_at IS NOT NULL)::int AS accepted,
         COUNT(*) FILTER (WHERE b.status = 'declined')::int AS declined,
         COUNT(*) FILTER (WHERE b.status = 'pending')::int AS pending,
         COUNT(*) FILTER (WHERE b.status = 'cancelled')::int AS cancelled,
         COUNT(*) FILTER (WHERE b.status = 'no_show')::int AS "noShow",
         COUNT(*) FILTER (WHERE b.status = 'disputed')::int AS disputed,
         COUNT(*) FILTER (WHERE b.status IN ${DONE})::int AS completed,
         COUNT(*) FILTER (WHERE b.status = 'payment_released')::int AS paid,
         ROUND(100.0 * COUNT(*) FILTER (WHERE b.accepted_at IS NOT NULL) / NULLIF(COUNT(*), 0), 1)::float8 AS "acceptRate",
         ROUND(100.0 * COUNT(*) FILTER (WHERE b.status IN ${DONE}) / NULLIF(COUNT(*), 0), 1)::float8 AS "completionRate",
         ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (b.accepted_at - b.created_at)) / 3600.0)
           FILTER (WHERE b.accepted_at IS NOT NULL))::numeric, 1)::float8 AS "hoursToAccept"
       FROM booking_requests b
       LEFT JOIN service_offerings o ON o.id = b.service_offering_id
       LEFT JOIN service_categories c ON c.id = o.service_category_id
       LEFT JOIN service_categories pc ON pc.id = c.parent_id
       CROSS JOIN bounds
       WHERE b.created_at >= start_at AND b.created_at < end_at
       GROUP BY 1
       ORDER BY ${groupBy === 'week' ? '1' : '2 DESC, 1'}
       LIMIT ${ROW_LIMIT}`,
      [from, to],
    );
    const counts = ['requests', 'accepted', 'declined', 'pending', 'cancelled', 'noShow', 'disputed', 'completed', 'paid'];
    return {
      title: 'Booking funnel and outcomes',
      notes: [
        `Booking requests created in the period, grouped by ${groupBy === 'week' ? 'the week they were created (week starting Monday)' : groupBy}.`,
        'Each request is counted once under its current status, so recent periods still have requests in progress.',
        '"Completed" includes bookings whose payment has been released. Time to accept is the median, in hours.',
      ],
      tables: [
        {
          title: `By ${groupBy}`,
          columns: [
            { key: 'group', label: { week: 'Week of', category: 'Category', city: 'City' }[groupBy] },
            { key: 'requests', label: 'Requests', format: 'int' as const },
            { key: 'accepted', label: 'Accepted', format: 'int' as const },
            { key: 'declined', label: 'Declined', format: 'int' as const },
            { key: 'pending', label: 'Still pending', format: 'int' as const },
            { key: 'cancelled', label: 'Cancelled', format: 'int' as const },
            { key: 'noShow', label: 'No-show', format: 'int' as const },
            { key: 'disputed', label: 'In dispute', format: 'int' as const },
            { key: 'completed', label: 'Completed', format: 'int' as const },
            { key: 'paid', label: 'Payment released', format: 'int' as const },
            { key: 'acceptRate', label: 'Accepted %', format: 'percent' as const },
            { key: 'completionRate', label: 'Completed %', format: 'percent' as const },
            { key: 'hoursToAccept', label: 'Hours to accept (median)', format: 'decimal' as const },
          ],
          rows,
          totals: sumColumns(rows, counts),
          truncated: rows.length >= ROW_LIMIT,
        },
      ],
    };
  }

  private async welperOnboarding(from: string, to: string) {
    const cohort: Record<string, ReportCell>[] = await this.db.query(
      `WITH ${BOUNDS}
       SELECT u.id, u.email, u.created_at AS "createdAt", u.status::text AS status,
         p.first_name AS "firstName", p.last_name AS "lastName",
         p.service_area_city AS city, p.province_code AS province,
         u.email_verified AS "emailVerified",
         u.signup_completed AS "signupCompleted",
         COALESCE(p.profile_completion_status::text = 'Complete', false) AS "profileComplete",
         COALESCE(p.payout_method_choice::text = 'stripe' AND p.stripe_connect_account_id IS NOT NULL, false) AS "payoutConnected",
         COALESCE(v.background_check_status::text IN ('Passed', 'Not Required'), false) AS "backgroundCleared",
         EXISTS (SELECT 1 FROM service_offerings o WHERE o.welper_id = u.id AND o.active) AS "hasOffering",
         EXISTS (SELECT 1 FROM booking_requests b WHERE b.welper_id = u.id) AS "hasRequest",
         EXISTS (SELECT 1 FROM booking_requests b WHERE b.welper_id = u.id AND b.status IN ${DONE}) AS "hasCompleted"
       FROM user_accounts u
       LEFT JOIN welper_profiles p ON p.welper_id = u.id
       LEFT JOIN verification_statuses v ON v.user_id = u.id
       CROSS JOIN bounds
       WHERE u.account_type::text = 'Welper' AND u.created_at >= start_at AND u.created_at < end_at
       ORDER BY u.created_at DESC
       LIMIT 5001`,
      [from, to],
    );
    const steps: [string, string][] = [
      ['emailVerified', 'Email verified'],
      ['signupCompleted', 'Signup finished'],
      ['profileComplete', 'Profile complete'],
      ['payoutConnected', 'Payout account connected'],
      ['backgroundCleared', 'Background check cleared'],
      ['hasOffering', 'Has an active service'],
      ['hasRequest', 'Received a booking request'],
      ['hasCompleted', 'Completed a job'],
    ];
    const total = cohort.length;
    const share = (count: number) => (total ? Math.round((1000 * count) / total) / 10 : null);
    const funnel = [
      { step: 'Signed up', welpers: total, share: total ? 100 : null },
      ...steps.map(([key, label]) => {
        const count = cohort.filter((row) => row[key] === true).length;
        return { step: label, welpers: count, share: share(count) };
      }),
    ];
    const setupSteps = steps.slice(0, 6);
    const notReady = cohort
      .map((row) => ({ row, missing: setupSteps.filter(([key]) => row[key] !== true).map(([, label]) => label) }))
      .filter(({ missing }) => missing.length > 0);
    return {
      title: 'Welper onboarding funnel',
      notes: [
        'Welper accounts created in the period, and how many have reached each step as of now.',
        'Steps are counted independently, not in strict order: a welper can connect payouts before finishing the profile.',
        'The second table lists welpers who are missing at least one setup step, newest first.',
        ...(total > 5000 ? ['More than 5,000 accounts matched; narrow the date range for exact figures.'] : []),
      ],
      tables: [
        {
          title: 'Funnel',
          columns: [
            { key: 'step', label: 'Step' },
            { key: 'welpers', label: 'Welpers', format: 'int' as const },
            { key: 'share', label: '% of signups', format: 'percent' as const },
          ],
          rows: funnel,
        },
        {
          title: 'Not ready to take bookings',
          columns: [
            { key: 'name', label: 'Name' },
            { key: 'email', label: 'Email' },
            { key: 'signedUp', label: 'Signed up' },
            { key: 'status', label: 'Account status' },
            { key: 'city', label: 'City' },
            { key: 'missing', label: 'Missing steps' },
          ],
          rows: notReady.slice(0, ROW_LIMIT).map(({ row, missing }) => ({
            name: [row.firstName, row.lastName].filter(Boolean).join(' ') || '—',
            email: row.email,
            signedUp: new Date(row.createdAt as string).toISOString().slice(0, 10),
            status: row.status,
            city: [row.city, row.province].filter(Boolean).join(', '),
            missing: missing.join('; '),
          })),
          truncated: notReady.length > ROW_LIMIT,
        },
      ],
    };
  }

  private async welperReliability(from: string, to: string) {
    const rows: Record<string, ReportCell>[] = await this.db.query(
      `WITH ${BOUNDS}, req AS (
         SELECT b.welper_id,
           COUNT(*)::int AS requests,
           COUNT(*) FILTER (WHERE b.accepted_at IS NOT NULL)::int AS accepted,
           COUNT(*) FILTER (WHERE b.status = 'declined')::int AS declined,
           COUNT(*) FILTER (WHERE b.status = 'cancelled' AND b.cancelled_by = b.welper_id)::int AS "welperCancelled",
           COUNT(*) FILTER (WHERE b.status = 'no_show')::int AS "noShow",
           COUNT(*) FILTER (WHERE b.status IN ${DONE})::int AS completed,
           COUNT(d.booking_id)::int AS disputes,
           ROUND(100.0 * COUNT(*) FILTER (WHERE b.accepted_at IS NOT NULL) / NULLIF(COUNT(*), 0), 1)::float8 AS "acceptRate",
           ROUND((percentile_cont(0.5) WITHIN GROUP (
               ORDER BY EXTRACT(EPOCH FROM (COALESCE(b.accepted_at, b.declined_at) - b.created_at)) / 3600.0)
             FILTER (WHERE COALESCE(b.accepted_at, b.declined_at) IS NOT NULL))::numeric, 1)::float8 AS "hoursToRespond"
         FROM booking_requests b
         LEFT JOIN (SELECT DISTINCT booking_id FROM disputes) d ON d.booking_id = b.id
         CROSS JOIN bounds
         WHERE b.created_at >= start_at AND b.created_at < end_at
         GROUP BY b.welper_id
       ), ratings AS (
         SELECT r.reviewee_id, ROUND(AVG(r.rating)::numeric, 2)::float8 AS rating, COUNT(*)::int AS reviews
         FROM reviews r CROSS JOIN bounds
         WHERE r.created_at >= start_at AND r.created_at < end_at
         GROUP BY r.reviewee_id
       ), earned AS (
         SELECT l.welper_id, SUM(l.welper_net_cents)::int AS earnings
         FROM welper_payout_ledger l CROSS JOIN bounds
         WHERE l.payment_released_at >= start_at AND l.payment_released_at < end_at
         GROUP BY l.welper_id
       )
       SELECT COALESCE(NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''), '—') AS name,
         u.email, u.status::text AS status, ${cityOf('p.service_area_city')} AS city,
         req.requests, req.accepted, req.declined, req."welperCancelled", req."noShow", req.completed, req.disputes,
         req."acceptRate", req."hoursToRespond",
         ratings.rating, COALESCE(ratings.reviews, 0) AS reviews, COALESCE(earned.earnings, 0) AS earnings
       FROM req
       LEFT JOIN user_accounts u ON u.id = req.welper_id
       LEFT JOIN welper_profiles p ON p.welper_id = req.welper_id
       LEFT JOIN ratings ON ratings.reviewee_id = req.welper_id
       LEFT JOIN earned ON earned.welper_id = req.welper_id
       ORDER BY req.requests DESC, name
       LIMIT ${ROW_LIMIT}`,
      [from, to],
    );
    return {
      title: 'Welper reliability scorecard',
      notes: [
        'One row per welper who received at least one booking request in the period.',
        'Ratings count reviews written in the period; earnings count payments released in the period.',
        '"No-show" is the booking status and does not say which side failed to show. Time to respond is the median hours to accept or decline.',
      ],
      tables: [
        {
          title: 'Welpers',
          columns: [
            { key: 'name', label: 'Welper' },
            { key: 'email', label: 'Email' },
            { key: 'status', label: 'Account status' },
            { key: 'city', label: 'City' },
            { key: 'requests', label: 'Requests', format: 'int' as const },
            { key: 'accepted', label: 'Accepted', format: 'int' as const },
            { key: 'declined', label: 'Declined', format: 'int' as const },
            { key: 'welperCancelled', label: 'Cancelled by welper', format: 'int' as const },
            { key: 'noShow', label: 'No-show', format: 'int' as const },
            { key: 'completed', label: 'Completed', format: 'int' as const },
            { key: 'disputes', label: 'Disputed bookings', format: 'int' as const },
            { key: 'acceptRate', label: 'Accepted %', format: 'percent' as const },
            { key: 'hoursToRespond', label: 'Hours to respond (median)', format: 'decimal' as const },
            { key: 'rating', label: 'Average rating', format: 'decimal' as const },
            { key: 'reviews', label: 'Reviews', format: 'int' as const },
            { key: 'earnings', label: 'Earnings (net)', format: 'money' as const },
          ],
          rows,
          truncated: rows.length >= ROW_LIMIT,
        },
      ],
    };
  }

  private async supplyDemand(from: string, to: string) {
    const rows: Record<string, ReportCell>[] = await this.db.query(
      `WITH ${BOUNDS}, cat AS (
         SELECT c.id, COALESCE(pc.name, c.name) AS name
         FROM service_categories c LEFT JOIN service_categories pc ON pc.id = c.parent_id
       ), supply AS (
         SELECT ${cityOf('p.service_area_city')} AS city, cat.name AS category, COUNT(DISTINCT o.welper_id)::int AS welpers
         FROM service_offerings o
         JOIN user_accounts u ON u.id = o.welper_id AND u.status::text = 'Active' AND u.signup_completed
         JOIN welper_profiles p ON p.welper_id = o.welper_id
         JOIN cat ON cat.id = o.service_category_id
         WHERE o.active
         GROUP BY 1, 2
       ), demand AS (
         SELECT ${cityOf(`b.address->>'city'`)} AS city, cat.name AS category,
           COUNT(*)::int AS requests,
           COUNT(*) FILTER (WHERE b.accepted_at IS NOT NULL)::int AS accepted,
           COUNT(*) FILTER (WHERE b.status = 'declined')::int AS declined,
           COUNT(*) FILTER (WHERE b.status = 'pending')::int AS pending
         FROM booking_requests b
         JOIN service_offerings o ON o.id = b.service_offering_id
         JOIN cat ON cat.id = o.service_category_id
         CROSS JOIN bounds
         WHERE b.created_at >= start_at AND b.created_at < end_at
         GROUP BY 1, 2
       ), jobs AS (
         SELECT ${cityOf('j.location_city')} AS city, cat.name AS category,
           COUNT(*)::int AS postings,
           COUNT(*) FILTER (WHERE j.booking_id IS NULL)::int AS "postingsUnfilled"
         FROM job_postings j
         JOIN cat ON cat.id = j.category_id
         CROSS JOIN bounds
         WHERE j.created_at >= start_at AND j.created_at < end_at
         GROUP BY 1, 2
       ), keys AS (
         SELECT city, category FROM supply
         UNION SELECT city, category FROM demand
         UNION SELECT city, category FROM jobs
       )
       SELECT k.city, k.category,
         COALESCE(s.welpers, 0) AS welpers,
         COALESCE(d.requests, 0) AS requests,
         COALESCE(d.accepted, 0) AS accepted,
         COALESCE(d.declined, 0) AS declined,
         COALESCE(d.pending, 0) AS pending,
         COALESCE(j.postings, 0) AS postings,
         COALESCE(j."postingsUnfilled", 0) AS "postingsUnfilled",
         ROUND((COALESCE(d.requests, 0) + COALESCE(j.postings, 0))::numeric / NULLIF(s.welpers, 0), 1)::float8 AS "demandPerWelper"
       FROM keys k
       LEFT JOIN supply s ON s.city = k.city AND s.category = k.category
       LEFT JOIN demand d ON d.city = k.city AND d.category = k.category
       LEFT JOIN jobs j ON j.city = k.city AND j.category = k.category
       ORDER BY (COALESCE(d.requests, 0) + COALESCE(j.postings, 0)) DESC, COALESCE(s.welpers, 0), k.city, k.category
       LIMIT ${ROW_LIMIT}`,
      [from, to],
    );
    return {
      title: 'Supply versus demand',
      notes: [
        'Demand is booking requests and job postings created in the period. Supply is welpers who are active today with an active service, whatever the period.',
        'A welper is counted under their main service-area city only, and sub-categories are rolled up to their main category.',
        'Rows with demand and no welpers are the gaps. Searches are not recorded, so demand that never became a request or posting is not shown.',
      ],
      tables: [
        {
          title: 'By city and category',
          columns: [
            { key: 'city', label: 'City' },
            { key: 'category', label: 'Category' },
            { key: 'welpers', label: 'Welpers available', format: 'int' as const },
            { key: 'requests', label: 'Booking requests', format: 'int' as const },
            { key: 'accepted', label: 'Accepted', format: 'int' as const },
            { key: 'declined', label: 'Declined', format: 'int' as const },
            { key: 'pending', label: 'Still pending', format: 'int' as const },
            { key: 'postings', label: 'Job postings', format: 'int' as const },
            { key: 'postingsUnfilled', label: 'Postings without a booking', format: 'int' as const },
            { key: 'demandPerWelper', label: 'Demand per welper', format: 'decimal' as const },
          ],
          rows,
          truncated: rows.length >= ROW_LIMIT,
        },
      ],
    };
  }
}
