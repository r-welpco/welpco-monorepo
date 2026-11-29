"use client";

import { Button } from "@welpco/ui";
import { formatReportCell, type OperationsReport } from "@/lib/services/admin-reports-service";

function csvCell(text: string): string {
  // A leading =, +, - or @ would be run as a formula by a spreadsheet.
  const safe = /^[=+\-@]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function DownloadCsvButton({ report }: { report: OperationsReport }) {
  function download() {
    const lines: string[] = [
      csvCell(`${report.title} — ${report.from} to ${report.to}`),
      csvCell(`Generated ${report.generatedAt}`),
    ];
    for (const table of report.tables) {
      lines.push("", csvCell(table.title), table.columns.map((column) => csvCell(column.label)).join(","));
      for (const row of table.rows) {
        lines.push(
          table.columns.map((column) => csvCell(formatReportCell(row[column.key], column.format, true))).join(","),
        );
      }
      if (table.totals) {
        lines.push(
          table.columns
            .map((column, index) =>
              index === 0
                ? "Total"
                : column.key in table.totals!
                  ? csvCell(formatReportCell(table.totals![column.key], column.format, true))
                  : "",
            )
            .join(","),
        );
      }
    }
    // BOM so Excel reads accents (city and category names) correctly.
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `welpco-${report.report}-${report.from}-to-${report.to}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Button type="button" variant="soft" onClick={download}>
      Download CSV
    </Button>
  );
}
