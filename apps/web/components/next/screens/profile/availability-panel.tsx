"use client";

/**
 * Weekly hours and time off. Hours are a draft until Save, checked first
 * (end after start, at least an hour, no overlap), as in the phone app.
 */

import { useMemo, useState } from "react";
import { formatClockRange } from "@/components/next/lib/clock";
import { CalendarClock, CalendarOff, Copy, Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toMinutes } from "@welpco/domain";

import { Btn, Callout, ErrorState, Field, FormLine, Input, Skeleton, Switch } from "@/components/next/ui";
import {
  draftFromApi,
  draftToApi,
  isDirty,
  validateWeek,
  weekReducer,
  type WeekAction,
  type WeekDraft,
} from "@/lib/availability/week-draft";
import {
  useAddAvailabilityException,
  useAvailability,
  useAvailabilityExceptions,
  useHolidays,
  useRemoveAvailabilityException,
  useUpdateAvailability,
} from "@/lib/hooks/use-profile";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import type { WelperProfile } from "@/types";

import { Panel, SaveFoot, type PanelStatus } from "@/components/next/ui/panel";

const WEEKDAYS = [0, 1, 2, 3, 4];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Monday-first weekday names, capitalised for use as row titles. */
function weekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: "long" });
  // 2 January 2023 was a Monday.
  return ALL_DAYS.map((day) => {
    const name = format.format(new Date(2023, 0, 2 + day));
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  });
}

/** `<input type="time">` has no 24:00; the end of the day shows as midnight. */
function toInputTime(time: string): string {
  return time === "24:00" ? "00:00" : time;
}

function fromInputTime(value: string, field: "start" | "end"): string {
  return field === "end" && value === "00:00" ? "24:00" : value;
}

function applyAll(week: WeekDraft, actions: WeekAction[]): WeekDraft {
  return actions.reduce(weekReducer, week);
}

export function AvailabilityPanel({
  userId,
  profile,
  status,
}: {
  userId: string;
  profile: WelperProfile | null | undefined;
  status: PanelStatus | null;
}) {
  const t = useTranslations("next.profile.panels.availability");
  const locale = useLocale();
  const apiErrorMessage = useApiErrorMessage();
  const common = useTranslations("next.shell.common");
  const schedule = useAvailability(userId);
  const save = useUpdateAvailability(userId);
  const dayNames = useMemo(() => weekdayNames(locale), [locale]);

  const savedSlots = schedule.data?.timeSlots;
  const base = useMemo(() => draftFromApi(savedSlots), [savedSlots]);
  const [draft, setDraft] = useState<WeekDraft | null>(null);
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [copyTo, setCopyTo] = useState<number[]>([]);
  const [justSaved, setJustSaved] = useState(false);

  // An untouched draft follows the server; an edited one is kept.
  const savedKey = JSON.stringify(draftToApi(base));
  const [seenKey, setSeenKey] = useState(savedKey);
  if (seenKey !== savedKey) {
    setSeenKey(savedKey);
    if (draft && JSON.stringify(draftToApi(draft)) === seenKey) setDraft(null);
  }

  const week = draft ?? base;
  const dirty = isDirty(week, savedSlots);
  const errors = useMemo(() => validateWeek(week), [week]);
  const valid = Object.keys(errors).length === 0;

  const dispatch = (...actions: WeekAction[]) => {
    setDraft(applyAll(week, actions));
    setJustSaved(false);
  };

  const openDays = week.days.filter((day) => day.slots.length > 0).length;
  const minutes = week.days
    .flatMap((day) => day.slots)
    .reduce((sum, slot) => {
      const start = toMinutes(slot.start);
      const end = toMinutes(slot.end);
      return start === null || end === null || end <= start ? sum : sum + (end - start);
    }, 0);
  const hours = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(minutes / 60);

  async function handleSave() {
    if (!dirty || !valid || save.isPending) return;
    try {
      await save.mutateAsync({
        timeSlots: draftToApi(week),
        recurringPattern: "weekly",
        effectiveStartDate: schedule.data?.effectiveStartDate,
        effectiveEndDate: schedule.data?.effectiveEndDate,
      });
      setJustSaved(true);
    } catch {
      // Shown from the mutation below.
    }
  }

  const calendarId = schedule.data?.id ?? "";
  const saveError = save.error instanceof Error ? apiErrorMessage(save.error) : null;
  const loading = schedule.isLoading && !schedule.data;
  if (schedule.isError && !schedule.data) {
    return <ErrorState message={common("loadError")} retryLabel={common("retry")} onRetry={() => void schedule.refetch()} />;
  }

  return (
    <>
      <Panel
        Icon={CalendarClock}
        title={t("title")}
        lead={t("lead")}
        status={status}
        footer={
          loading ? undefined : (
            <SaveFoot
              note={
                dirty ? (valid ? t("unsaved") : t("fixErrors")) : justSaved ? t("saved") : null
              }
              tone={dirty ? (valid ? "muted" : "bad") : justSaved ? "good" : "muted"}
            >
              {dirty ? (
                <Btn
                  variant="secondary"
                  disabled={save.isPending}
                  onClick={() => {
                    setDraft(null);
                    setCopyFrom(null);
                  }}
                >
                  {t("discard")}
                </Btn>
              ) : null}
              <Btn
                onClick={() => void handleSave()}
                loading={save.isPending}
                disabled={!dirty || !valid || save.isPending}
              >
                {t("save")}
              </Btn>
            </SaveFoot>
          )
        }
      >
        {saveError ? (
          <Callout tone="red" role="alert">
            {saveError}
          </Callout>
        ) : null}

        {loading ? (
          <div role="status" aria-label={t("loading")} className="nx-col nx-gap-3">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} height={56} />
            ))}
          </div>
        ) : (
          <>
            <p className="nx-week-summary" data-dirty={dirty} aria-live="polite">
              {openDays === 0 ? t(schedule.data?.flexibleWithoutHours ? "flexibleHours" : "summaryEmpty") : t("summary", { days: openDays, hours })}
            </p>

            {openDays === 0 ? (
              <div className="nx-week-presets">
                <span className="nx-muted">{t("presets.label")}</span>
                <div className="nx-chips">
                  <button
                    type="button"
                    className="nx-chip"
                    onClick={() =>
                      dispatch(...WEEKDAYS.map((day) => ({ type: "toggleDay" as const, day, open: true })))
                    }
                  >
                    {t("presets.weekdays")}
                  </button>
                  <button
                    type="button"
                    className="nx-chip"
                    onClick={() =>
                      dispatch(...ALL_DAYS.map((day) => ({ type: "toggleDay" as const, day, open: true })))
                    }
                  >
                    {t("presets.everyDay")}
                  </button>
                </div>
              </div>
            ) : null}

            <ul className="nx-hours">
              {week.days.map((day, index) => {
                const name = dayNames[index] ?? "";
                const open = day.slots.length > 0;
                return (
                  <li key={index} className="nx-hours-day" data-open={open}>
                    <div className="nx-hours-day-head">
                      <Switch
                        checked={open}
                        onChange={(next) => {
                          if (!next && copyFrom === index) setCopyFrom(null);
                          dispatch({ type: "toggleDay", day: index, open: next });
                        }}
                        label={t("dayToggle", { day: name })}
                      />
                      <span className="nx-hours-day-name">{name}</span>
                      {!open ? <span className="nx-muted">{t("closed")}</span> : null}
                    </div>

                    {open ? (
                      <div className="nx-hours-day-body">
                        {day.slots.map((slot) => {
                          const error = errors[slot.key];
                          return (
                            <div key={slot.key} className="nx-week-slot">
                              <div className="nx-week-slot-row">
                                <input
                                  type="time"
                                  step={900}
                                  className="nx-input nx-week-time"
                                  aria-label={t("startAria", { day: name })}
                                  aria-invalid={error ? true : undefined}
                                  value={toInputTime(slot.start)}
                                  onChange={(event) =>
                                    dispatch({
                                      type: "setTime",
                                      day: index,
                                      key: slot.key,
                                      field: "start",
                                      value: fromInputTime(event.target.value, "start"),
                                    })
                                  }
                                />
                                <span className="nx-muted">{t("to")}</span>
                                <input
                                  type="time"
                                  step={900}
                                  className="nx-input nx-week-time"
                                  aria-label={t("endAria", { day: name })}
                                  aria-invalid={error ? true : undefined}
                                  value={toInputTime(slot.end)}
                                  onChange={(event) =>
                                    dispatch({
                                      type: "setTime",
                                      day: index,
                                      key: slot.key,
                                      field: "end",
                                      value: fromInputTime(event.target.value, "end"),
                                    })
                                  }
                                />
                                {day.slots.length > 1 ? (
                                  <button
                                    type="button"
                                    className="nx-icon-btn"
                                    aria-label={t("removeSlotAria", { day: name })}
                                    onClick={() =>
                                      dispatch({ type: "removeSlot", day: index, key: slot.key })
                                    }
                                  >
                                    <X size={18} strokeWidth={2} aria-hidden />
                                  </button>
                                ) : null}
                              </div>
                              {error ? (
                                <span className="nx-error" role="alert">
                                  {t(`errors.${error}`)}
                                </span>
                              ) : null}
                            </div>
                          );
                        })}

                        <div className="nx-hours-day-actions">
                          <button
                            type="button"
                            className="nx-week-link"
                            onClick={() => dispatch({ type: "addSlot", day: index })}
                          >
                            <Plus size={16} strokeWidth={2.2} aria-hidden />
                            {t("addSlot")}
                          </button>
                          <button
                            type="button"
                            className="nx-week-link"
                            aria-expanded={copyFrom === index}
                            onClick={() => {
                              setCopyFrom(copyFrom === index ? null : index);
                              setCopyTo([]);
                            }}
                          >
                            <Copy size={15} strokeWidth={2.2} aria-hidden />
                            {t("copy")}
                          </button>
                        </div>

                        {copyFrom === index ? (
                          <div className="nx-week-copy" role="group" aria-label={t("copyTitle", { day: name })}>
                            <span className="nx-strong">{t("copyTitle", { day: name })}</span>
                            <div className="nx-chips">
                              {ALL_DAYS.filter((other) => other !== index).map((other) => (
                                <button
                                  key={other}
                                  type="button"
                                  className="nx-chip"
                                  aria-pressed={copyTo.includes(other)}
                                  onClick={() =>
                                    setCopyTo((current) =>
                                      current.includes(other)
                                        ? current.filter((value) => value !== other)
                                        : [...current, other],
                                    )
                                  }
                                >
                                  {dayNames[other]}
                                </button>
                              ))}
                            </div>
                            <div className="nx-panel-actions">
                              <Btn
                                size="sm"
                                disabled={copyTo.length === 0}
                                onClick={() => {
                                  dispatch({ type: "copyDay", from: index, to: copyTo });
                                  setCopyFrom(null);
                                }}
                              >
                                {t("copyApply")}
                              </Btn>
                              <Btn
                                size="sm"
                                variant="secondary"
                                onClick={() => setCopyTo(ALL_DAYS.filter((other) => other !== index))}
                              >
                                {t("copyAll")}
                              </Btn>
                              <Btn size="sm" variant="secondary" onClick={() => setCopyFrom(null)}>
                                {t("cancel")}
                              </Btn>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Panel>

      {loading ? null : (
        <TimeOffPanel
          calendarId={calendarId}
          province={profile?.serviceArea?.centerAddress?.stateProvince || undefined}
          country={profile?.serviceArea?.centerAddress?.country || "CA"}
        />
      )}
    </>
  );
}

/* ---------- time off ---------- */

function localIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** API dates arrive as "YYYY-MM-DD", full ISO strings or Dates; keep the calendar date. */
function toDateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const iso = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
}

/** Midnight UTC of a calendar date: the API client reads the UTC parts. */
function utcDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

const REASON_MAX = 200;

function TimeOffPanel({
  calendarId,
  province,
  country,
}: {
  calendarId: string;
  province?: string;
  country: string;
}) {
  const t = useTranslations("next.profile.panels.timeOff");
  const locale = useLocale();
  const apiErrorMessage = useApiErrorMessage();
  const [todayIso] = useState(() => localIso(new Date()));
  const { data: exceptions = [] } = useAvailabilityExceptions(calendarId);
  const add = useAddAvailabilityException(calendarId);
  const remove = useRemoveAvailabilityException(calendarId);
  const year = todayIso.slice(0, 4);
  const { data: holidays = [] } = useHolidays({
    countryCode: country,
    provinceCode: province ?? null,
    from: todayIso,
    to: `${Number(year) + 1}-01-31`,
  });

  const [adding, setAdding] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    [locale],
  );
  const formatRange = (from: string, to: string) =>
    from === to
      ? dateFormat.format(utcDate(from))
      : t("range", { from: dateFormat.format(utcDate(from)), to: dateFormat.format(utcDate(to)) });

  const upcoming = exceptions
    .flatMap((exception) => {
      const from = toDateOnly(exception.date);
      if (!from) return [];
      const endRaw = toDateOnly(exception.endDate ?? null);
      const to = endRaw && endRaw > from ? endRaw : from;
      if (to < todayIso) return [];
      return [
        {
          id: exception.id,
          from,
          to,
          available: exception.available === true,
          hours: formatClockRange(exception.startTime, exception.endTime, locale),
          reason: exception.reason?.trim() || null,
        },
      ];
    })
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));

  const seen = new Set<string>();
  const holidayChips = holidays
    .flatMap((holiday) => {
      const date = toDateOnly(holiday.date);
      if (!date || date < todayIso) return [];
      const key = `${date}|${holiday.name}`;
      if (seen.has(key)) return [];
      seen.add(key);
      if (upcoming.some((item) => !item.hours && item.from <= date && date <= item.to)) return [];
      const endRaw = toDateOnly(holiday.endDate ?? null);
      return [{ id: holiday.id, name: holiday.name, date, end: endRaw && endRaw > date ? endRaw : date }];
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  async function addTimeOff(from: string, to: string, why: string) {
    if (!calendarId || add.isPending) return;
    try {
      await add.mutateAsync({
        date: utcDate(from),
        endDate: to > from ? utcDate(to) : undefined,
        available: false,
        reason: why.trim() || undefined,
      });
      setAdding(false);
      setStart("");
      setEnd("");
      setReason("");
      setFormError(null);
    } catch {
      // Shown from the mutation below.
    }
  }

  const requestError =
    add.error instanceof Error
      ? apiErrorMessage(add.error)
      : remove.error instanceof Error
        ? apiErrorMessage(remove.error)
        : null;

  return (
    <Panel Icon={CalendarOff} title={t("title")} lead={t("lead")}>
      {requestError ? (
        <Callout tone="red" role="alert">
          {requestError}
        </Callout>
      ) : null}

      {!calendarId ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("needsHours")}
        </p>
      ) : (
        <>
          {upcoming.length === 0 ? (
            <p className="nx-muted" style={{ margin: 0 }}>
              {t("empty")}
            </p>
          ) : (
            <ul className="nx-timeoff">
              {upcoming.map((item) => (
                <li key={item.id}>
                  <span className="nx-timeoff-text">
                    <span className="nx-strong">{[formatRange(item.from, item.to), item.hours].filter(Boolean).join(" · ")}</span>
                    <span className="nx-muted">
                      {item.reason ?? (item.available ? t("extraDay") : t("dayOff"))}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="nx-icon-btn"
                    aria-label={t("removeAria", { dates: [formatRange(item.from, item.to), item.hours].filter(Boolean).join(" · ") })}
                    disabled={remove.isPending}
                    onClick={() => void remove.mutateAsync(item.id).catch(() => {})}
                  >
                    <X size={18} strokeWidth={2} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {adding ? (
            <form
              className="nx-timeoff-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!start) return setFormError(t("errors.start"));
                if (end && end < start) return setFormError(t("errors.endBeforeStart"));
                setFormError(null);
                void addTimeOff(start, end || start, reason);
              }}
            >
              <FormLine>
                <Field label={t("from")} flex="1 1 160px">
                  {(ids) => (
                    <Input
                      id={ids.id}
                      type="date"
                      min={todayIso}
                      value={start}
                      onChange={(event) => setStart(event.target.value)}
                      required
                    />
                  )}
                </Field>
                <Field label={t("to")} hint={t("toHint")} flex="1 1 160px">
                  {(ids) => (
                    <Input
                      id={ids.id}
                      aria-describedby={ids.describedBy}
                      type="date"
                      min={start || todayIso}
                      value={end}
                      onChange={(event) => setEnd(event.target.value)}
                    />
                  )}
                </Field>
              </FormLine>
              <Field label={t("reason")}>
                {(ids) => (
                  <Input
                    id={ids.id}
                    value={reason}
                    maxLength={REASON_MAX}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={t("reasonPlaceholder")}
                  />
                )}
              </Field>
              {formError ? (
                <span className="nx-error" role="alert">
                  {formError}
                </span>
              ) : null}
              <div className="nx-panel-actions">
                <Btn type="submit" loading={add.isPending} disabled={add.isPending}>
                  {t("add")}
                </Btn>
                <Btn
                  variant="secondary"
                  onClick={() => {
                    setAdding(false);
                    setFormError(null);
                  }}
                >
                  {t("cancel")}
                </Btn>
              </div>
            </form>
          ) : (
            <div className="nx-panel-actions">
              <Btn variant="secondary" onClick={() => setAdding(true)}>
                <Plus size={18} strokeWidth={2} aria-hidden />
                {t("addOpen")}
              </Btn>
            </div>
          )}

          {holidayChips.length > 0 ? (
            <div className="nx-timeoff-holidays">
              <span className="nx-muted">{t("holidays")}</span>
              <div className="nx-chips">
                {holidayChips.map((holiday) => (
                  <button
                    key={holiday.id}
                    type="button"
                    className="nx-chip"
                    disabled={add.isPending}
                    aria-label={t("holidayAria", {
                      name: holiday.name,
                      date: formatRange(holiday.date, holiday.end),
                    })}
                    onClick={() => void addTimeOff(holiday.date, holiday.end, holiday.name)}
                  >
                    <Plus size={15} strokeWidth={2.2} aria-hidden />
                    {holiday.name}
                    <span className="nx-timeoff-holiday-date">{formatRange(holiday.date, holiday.end)}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </Panel>
  );
}
