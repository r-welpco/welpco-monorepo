"use client";

import { useRef, useState } from "react";
import { CalendarPlus, Download, ExternalLink } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { googleCalendarUrl, visitCalendarEvent, visitCalendarFile, type BookingWindow } from "@welpco/domain";
import { Btn, LinkBtn } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";

type Props = { booking: BookingWindow & { id: string }; service: string; when: string; now: number };

export function AddToCalendar({ booking, service, when, now }: Props) {
  const locale = useLocale();
  const subscription = useTranslations("next.settings.subscription");
  const t = useTranslations("next.bookingDetail.calendar");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const event = visitCalendarEvent(booking, service, now);
  if (!event) return null;
  const zone = new Intl.DateTimeFormat(locale, { timeZone: event.timeZone, timeZoneName: "long" })
    .formatToParts(event.startDate).find(part => part.type === "timeZoneName")?.value;

  return (
    <>
      <Btn ref={trigger} size="sm" variant="tint" className="nx-visit-calendar" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CalendarPlus size={17} aria-hidden />{t("add")}
      </Btn>
      <Dialog open={open} onOpenChange={setOpen} size="sm" title={t("add")} description={t("once")}
        onCloseAutoFocus={(e) => { e.preventDefault(); trigger.current?.focus(); }}>
        <div className="nx-col nx-gap-3">
          <div className="nx-col nx-gap-1">
            <strong>{event.title}</strong>
            <span>{when}</span>
            <span className="nx-muted">{zone ?? event.timeZone}</span>
          </div>
          <LinkBtn external href={googleCalendarUrl(event)} variant="secondary" block>
            {t("google")}<ExternalLink size={16} aria-hidden />
          </LinkBtn>
          <a className="nx-btn nx-btn-secondary nx-btn-block" download={"welpco-" + booking.scheduledDate + ".ics"}
            href={"data:text/calendar;charset=utf-8," + encodeURIComponent(visitCalendarFile(event, new Date(now)))}>
            <Download size={16} aria-hidden />{t("file")}
          </a>
          <LinkBtn href="/dashboard/settings?tab=calendar" variant="tint" block>
            {subscription("title")}
          </LinkBtn>
        </div>
      </Dialog>
    </>
  );
}
