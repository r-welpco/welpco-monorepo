"use client";

import { useTranslations } from "next-intl";
import { isBefore, startOfDay } from "date-fns";
import { parseDay } from "@/components/next/lib/clock";
import { CalendarClock } from "lucide-react";

/** Calendar context only. The server still determines status and available actions. */
export function PastDate({ value }: { value?: string | null }) {
  const t = useTranslations("next.shell.common");
  const date = parseDay(value);
  if (!date || !isBefore(date, startOfDay(new Date()))) return null;
  return (
    <span className="nx-past-date">
      <CalendarClock size={17} aria-hidden />
      {t("pastDate")}
    </span>
  );
}
