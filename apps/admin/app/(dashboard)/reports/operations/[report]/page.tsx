import {
  Button,
  Card,
  Flex,
  Table,
  TableBody,
  TableCell,
  TableColumnHeaderCell,
  TableHeader,
  TableRow,
  Text,
} from "@welpco/ui";
import Link from "next/link";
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
          <div style={{ overflowX: "auto" }}>
            <Table>
              <TableHeader>
                <TableRow>
                  {table.columns.map((column) => (
                    <TableColumnHeaderCell key={column.key} justify={isNumeric(column) ? "end" : "start"}>
                      {column.label}
                    </TableColumnHeaderCell>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row, index) => (
                  <TableRow key={index}>
                    {table.columns.map((column) => (
                      <TableCell key={column.key} justify={isNumeric(column) ? "end" : "start"}>
                        {formatReportCell(row[column.key], column.format)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {table.totals ? (
                  <TableRow>
                    {table.columns.map((column, index) => (
                      <TableCell key={column.key} justify={isNumeric(column) ? "end" : "start"}>
                        <Text weight="bold">
                          {index === 0
                            ? "Total"
                            : column.key in table.totals!
                              ? formatReportCell(table.totals![column.key], column.format)
                              : ""}
                        </Text>
                      </TableCell>
                    ))}
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
        )}
      </Flex>
    </Card>
  );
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
    report = await getOperationsReport(definition.key, { from, to, groupBy });
  } catch (e) {
    err = e instanceof Error ? e.message : "Failed to load the report";
  }

  return (
    <Flex direction="column" gap="4">
      <AdminPageHeader title={definition.title} description={definition.description} />

      <Card size="3">
        <form method="get">
          <Flex gap="3" align="end" wrap="wrap">
            <NativeFormField label="From">
              <input {...nativeInputProps()} type="date" name="from" defaultValue={report?.from ?? from ?? ""} />
            </NativeFormField>
            <NativeFormField label="To">
              <input {...nativeInputProps()} type="date" name="to" defaultValue={report?.to ?? to ?? ""} />
            </NativeFormField>
            {definition.key === "booking-funnel" ? (
              <NativeFormField label="Group by">
                <select {...nativeSelectProps()} name="groupBy" defaultValue={groupBy ?? "week"}>
                  <option value="week">Week</option>
                  <option value="category">Category</option>
                  <option value="city">City</option>
                </select>
              </NativeFormField>
            ) : null}
            <Button type="submit">Apply</Button>
            {report ? <DownloadCsvButton report={report} /> : null}
            <Button asChild variant="ghost">
              <Link href="/reports">All reports</Link>
            </Button>
          </Flex>
        </form>
      </Card>

      {err ? <AdminErrorCallout message={err} /> : null}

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
          {report.tables.map((table) => (
            <ReportTableView key={table.title} table={table} />
          ))}
        </>
      ) : null}
    </Flex>
  );
}
