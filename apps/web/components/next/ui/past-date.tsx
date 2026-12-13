"use client";

import { useTranslations } from "next-intl";
import { isBefore, startOfDay } from "date-fns";
import { parseDay } from "@/components/next/lib/clock";
import { Badge } from "@/components/next/ui";

/** Calendar context only. The server still determines status and available actions. */
export function PastDate({ value }: { value?: string | null }) {
  const t = useTranslations("next.shell.common");
  const date = parseDay(value);
  if (!date || !isBefore(date, startOfDay(new Date()))) return null;
  return <Badge tone="amber">{t("pastDate")}</Badge>;
}
