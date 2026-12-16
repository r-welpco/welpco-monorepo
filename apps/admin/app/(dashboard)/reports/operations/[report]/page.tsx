import {
  Button,
  Card,
  Flex,
  Text,
} from "@welpco/ui";
import styles from "../../reports.module.css";
import { ReportRetry } from "../../report-navigation";
import { notFound } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminErrorCallout } from "@/components/admin-callout";
import { AdminPageHeader } from "@/components/admin-page-header";
import { NativeFormField, nativeInputProps, nativeSelectProps } from "@/components/native-form-field";
import {
  formatReportCell,
  getOperationsReport,
  OPERATIONS_REPORTS,
  type OperationsReport,
  type ReportColumn,
  type ReportTable,
} from "@/lib/services/admin-reports-service";
import { DownloadCsvButton } from "./download-csv-button";

export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isNumeric = (column: ReportColumn) => column.format !== undefined && column.format !== "text";

function ReportTableView({ table }: { table: ReportTable }) {
  return (
    <Card size="3">
      <Flex direction="column" gap="3">
        <Flex justify="between" align="center" gap="3" wrap="wrap">
          <Text size="4" weight="bold">
            {table.title}
          </Text>
          <Text size="2" color="gray">
            {table.rows.length.toLocaleString("en-CA")} {table.rows.length === 1 ? "row" : "rows"}
            {table.truncated ? " (list cut short — narrow the dates or download for a smaller range)" : ""}
          </Text>
        </Flex>
        {table.rows.length === 0 ? (
          <Text color="gray">Nothing in this period.</Text>
        ) : (
          <div className={styles.results} role="region" tabIndex={0} aria-label={table.title}>
            <table aria-label={table.title}>
              <thead>
                <tr>
                  {table.columns.map((column) => (
                    <th scope="col" key={column.key} data-numeric={isNumeric(column)}>
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={index}>
                    {table.columns.map((column) => (
                      <td data-label={column.label} key={column.key} data-numeric={isNumeric(column)}>
                        {formatReportCell(row[column.key], column.format)}
                      </td>
                    ))}
                  </tr>
                ))}
                {table.totals ? (
                  <tr>
                    {table.columns.map((column, index) => (
                      <td data-label={column.label} key={column.key} data-numeric={isNumeric(column)}>
                        <Text weight="bold">
                          {index === 0
                            ? "Total"
                            : column.key in table.totals!
                              ? formatReportCell(table.totals![column.key], column.format)
                              : ""}
                        </Text>
                      </td>
                    ))}
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </Flex>
    </Card>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  return { title: OPERATIONS_REPORTS.find(item => item.key === report)?.title ?? "Reports" };
}

export default async function OperationsReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<{ from?: string; to?: string; groupBy?: string }>;
}) {
  const { report: reportKey } = await params;
  const definition = OPERATIONS_REPORTS.find((candidate) => candidate.key === reportKey);
  if (!definition) notFound();

  const sp = await searchParams;
  const from = sp.from && DAY.test(sp.from) ? sp.from : undefined;
  const to = sp.to && DAY.test(sp.to) ? sp.to : undefined;
  const groupBy = sp.groupBy;

  let report: OperationsReport | null = null;
  let err: string | null = null;
  try {
    if ((sp.from && !from) || (sp.to && !to) || (from && to && from > to)) {
      throw new Error("Choose valid dates with From on or before To.");
    }
    report = await getOperationsReport(definition.key, { from, to, groupBy });
  } catch (e) {
    err = e instanceof Error ? e.message : "Failed to load the report";
  }

  return (
    <Flex direction="column" gap="4">
      <AdminPageHeader title={definition.title} description={definition.description} />

      <Card size="3">
        <form method="get" className={styles.dates}>
          <Flex gap="3" align="end" wrap="wrap">
            <NativeFormField label="From">
              <input aria-label="From" {...nativeInputProps()} type="date" name="from" defaultValue={report?.from ?? from ?? ""} />
            </NativeFormField>
            <NativeFormField label="To">
              <input aria-label="To" {...nativeInputProps()} type="date" name="to" defaultValue={report?.to ?? to ?? ""} />
            </NativeFormField>
            {definition.key === "booking-funnel" ? (
              <NativeFormField label="Group by">
                <select aria-label="Group by" {...nativeSelectProps()} name="groupBy" defaultValue={groupBy ?? "week"}>
                  <option value="week">Week</option>
                  <option value="category">Category</option>
                  <option value="city">City</option>
                </select>
              </NativeFormField>
            ) : null}
            <Button type="submit">Apply</Button>
            {report ? <DownloadCsvButton report={report} /> : null}

          </Flex>
        </form>
      </Card>

      {err ? <AdminErrorCallout message={<>{err} <ReportRetry /></>} /> : null}

      {report ? (
        <>
          <Card size="2">
            <Flex direction="column" gap="1">
              {report.notes.map((note) => (
                <Text key={note} size="2" color="gray">
                  {note}
                </Text>
              ))}
              <Text size="1" color="gray">
                {report.from} to {report.to} (Toronto dates, inclusive). Generated{" "}
                <AdminDateTime value={report.generatedAt} />.
              </Text>
            </Flex>
          </Card>
          {!report.tables.length && <p>No data for this period. Try a wider date range.</p>}
          {report.tables.map((table) => (
            <ReportTableView key={table.title} table={table} />
          ))}
        </>
      ) : null}
    </Flex>
  );
}
