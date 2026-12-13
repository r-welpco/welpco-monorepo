/**
 * Pure helpers for the booking detail screen. Ported unchanged in behaviour
 * from the classic booking detail page so both UIs compute the same values.
 */
import { formatClock, formatDay } from "@/components/next/lib/clock";
import type { Locale } from "date-fns";
import { snapReceiptBillingWindow } from "@/lib/booking/booking-pricing";
import type { ReceiptEvidenceFile } from "@/lib/services/booking-service";
import type { Tone } from "@/components/next/ui";

function parseDate(dateStr: string): Date {
  // Date-only strings (YYYY-MM-DD) get a local midnight so they are not shown
  // as the previous day in western timezones.
  return dateStr.length === 10 ? new Date(dateStr + "T00:00:00") : new Date(dateStr);
}

export function formatDateTime(dateStr: string | null | undefined, locale?: Locale): string {
  if (!dateStr) return "—";
  try {
    const date = parseDate(dateStr);
    if (Number.isNaN(date.getTime())) return dateStr;
    if (dateStr.length === 10) return formatDay(date, locale ?? "en");
    const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    return `${formatDay(date, locale ?? "en", { short: true })} · ${formatClock(clock, locale ?? "en")}`;
  } catch {
    return dateStr;
  }
}

export function formatDate(dateStr: string | null | undefined, locale?: Locale): string {
  if (!dateStr) return "—";
  try {
    const date = parseDate(dateStr);
    return Number.isNaN(date.getTime()) ? dateStr : formatDay(date, locale ?? "en");
  } catch {
    return dateStr;
  }
}

function isoToDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDatetimeLocalValue(date: Date): string {
  return isoToDatetimeLocal(date.toISOString());
}

export function applyReceiptBillingWindow(
  checkIn: Date,
  checkOut: Date,
): { checkInLocal: string; checkOutLocal: string } {
  const snapped = snapReceiptBillingWindow(checkIn, checkOut);
  return {
    checkInLocal: toDatetimeLocalValue(snapped.checkIn),
    checkOutLocal: toDatetimeLocalValue(snapped.checkOut),
  };
}

export function previewReceiptTotalCents(
  checkInLocal: string,
  checkOutLocal: string,
  hourlyRate: number,
): number {
  const a = new Date(checkInLocal).getTime();
  const b = new Date(checkOutLocal).getTime();
  if (!checkInLocal || !checkOutLocal || Number.isNaN(a) || Number.isNaN(b) || b <= a) return 0;
  const hours = (b - a) / (1000 * 60 * 60);
  return Math.round(hours * hourlyRate * 100);
}

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic"]);

/** Human filename from the opaque storage key (everything after the last slash). */
export function evidenceFilename(file: Pick<ReceiptEvidenceFile, "key">, fallback: string): string {
  const tail = file.key.split("/").pop() ?? file.key;
  return tail || fallback;
}

export function isImageEvidence(file: Pick<ReceiptEvidenceFile, "key">): boolean {
  const dot = file.key.lastIndexOf(".");
  if (dot === -1) return false;
  return IMAGE_EXTENSIONS.has(file.key.slice(dot + 1).toLowerCase());
}

export type TimelineKey =
  | "created"
  | "accepted"
  | "checkedIn"
  | "checkedOut"
  | "receiptSent"
  | "completed"
  | "cancelled"
  | "declined";

export interface TimelineEvent {
  key: TimelineKey;
  date: string | null;
}

export type ConfirmKind = "accept" | "decline" | "check-in" | "cancel" | "modify";

export const DISPUTABLE_STATUSES = ["in_progress", "completed", "payment_released", "no_show"];

const STATUS_TONE: Record<string, Tone> = {
  pending: "amber",
  accepted: "green",
  in_progress: "green",
  completed: "gray",
  payment_released: "green",
  cancelled: "red",
  declined: "red",
  disputed: "amber",
  no_show: "red",
};

export function statusTone(status: string): Tone {
  return STATUS_TONE[status] ?? "gray";
}
