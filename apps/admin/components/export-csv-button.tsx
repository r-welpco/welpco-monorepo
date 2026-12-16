"use client";

import { SignInAgain } from "./sign-in-again";
import { Button } from "@welpco/ui";
import { useEffect, useRef, useState } from "react";
import { apiClient, ApiClientError } from "@/lib/api/client";

const PAGE_SIZE = 100;
const MAX_ROWS = 5000;

type Row = Record<string, unknown>;

/** `{ customer: { email } }` becomes a `customer.email` column; arrays and deeper objects become JSON text. */
function flatten(row: Row): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value == null) out[key] = "";
    else if (Array.isArray(value)) out[key] = JSON.stringify(value);
    else if (typeof value === "object") {
      for (const [inner, innerValue] of Object.entries(value as Row)) {
        out[`${key}.${inner}`] =
          innerValue == null ? "" : typeof innerValue === "object" ? JSON.stringify(innerValue) : String(innerValue);
      }
    } else out[key] = String(value);
  }
  return out;
}

function csvCell(text: string): string {
  // A leading =, +, - or @ would be run as a formula by a spreadsheet.
  const safe = /^[=+\-@]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Downloads every row of a paged admin list as CSV, using the list's own
 * endpoint and the filters currently applied on the page.
 */
export function ExportCsvButton({
  endpoint,
  params,
  filename,
  paging = "page",
  showScope = false,
}: {
  endpoint: string;
  /** Current filters; paging parameters are added here. */
  params?: Record<string, string | undefined>;
  filename: string;
  /** Whether the endpoint pages with `page` or with `offset`. */
  paging?: "page" | "offset";
  showScope?: boolean;
}) {
  const current = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);
  const busy = progress !== null;
  const filterKey = JSON.stringify(params);
  useEffect(() => () => current.current?.abort(), [endpoint, filterKey]);
  const [note, setNote] = useState<string | null>(null);

  async function download() {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setProgress(0);
    setNote(null);
    try {
      const filters = Object.fromEntries(
        Object.entries(params ?? {}).filter(([key, value]) => value && !["page", "offset", "limit"].includes(key)),
      );
      const rows: Row[] = [];
      for (let page = 1; rows.length < MAX_ROWS; page += 1) {
        const response = await apiClient.get<Row | Row[]>(endpoint, {
          signal: controller.signal,
          params: {
            ...filters,
            limit: PAGE_SIZE,
            ...(paging === "page" ? { page } : { offset: rows.length }),
          },
        });
        controller.signal.throwIfAborted();
        const batch = (Array.isArray(response) ? response : Object.values(response).find(Array.isArray)) as
          | Row[]
          | undefined;
        if (!batch?.length) break;
        rows.push(...batch);
        setProgress(rows.length);
        if (Array.isArray(response)) break;
        if (typeof response.total === "number" ? rows.length >= response.total : batch.length < PAGE_SIZE) break;
      }
      if (rows.length === 0) {
        setNote("Nothing to export.");
        return;
      }
      const flat = rows.slice(0, MAX_ROWS).map(flatten);
      const columns = [...new Set(flat.flatMap((row) => Object.keys(row)))];
      const lines = [columns.map(csvCell).join(","), ...flat.map((row) => columns.map((c) => csvCell(row[c] ?? "")).join(","))];
      // BOM so Excel reads accents correctly.
      const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNote(rows.length >= MAX_ROWS ? `Exported the first ${MAX_ROWS.toLocaleString("en-CA")} rows.` : null);
    } catch (e) {
      if (e instanceof ApiClientError && e.statusCode === 401) setExpired(true);
      setNote(controller.signal.aborted ? "Export cancelled." : "Export failed. No file was saved.");
    } finally {
      current.current = null;
      setProgress(null);
    }
  }

  return (
    <>
      {expired ? <SignInAgain /> : busy ? <>
        <Button type="button" variant="soft" color="gray" onClick={() => current.current?.abort()}>Cancel export</Button>
        <small role="status">{progress ? progress.toLocaleString("en-CA") + " rows prepared" : "Preparing…"}</small>
      </> : <Button type="button" variant="soft" color="gray" onClick={download}>Export CSV</Button>}
      {showScope && !busy && !note && <small>All matches · up to {MAX_ROWS.toLocaleString("en-CA")}</small>}
      {note ? (
        <span role="status" className="badge">
          {note}
        </span>
      ) : null}
    </>
  );
}
