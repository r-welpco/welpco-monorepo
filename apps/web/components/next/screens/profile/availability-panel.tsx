"use client";

/**
 * Weekly hours and time off. Hours are a draft until Save, checked first
 * (end after start, at least an hour, no overlap), as in the phone app.
 */

import { useQuery } from "@tanstack/react-query";
import { getUpcomingBookings, welperWeekQuery } from "@/lib/services/booking-service";
import { Dialog, ConfirmDialog } from "@/components/next/ui/dialog";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { formatClockRange } from "@/components/next/lib/clock";
import { CalendarClock, CalendarOff, Plus, Trash2, Undo2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Btn, Callout, ErrorState, Field, FormLine, Input, Skeleton } from "@/components/next/ui";
import {
  apiDayToUi, groupedHours, hoursLabel, selectedPreset, toggleWeekday, WEEK_PRESETS,
  narrowsHours, weeklyVisitImpact, parseDateOnly, todayLocalIso, reviewTimeOff, type TimeOffDraft, type TimeOffAction, type HoursDraft, type WeeklyGroup,
  holidayName,
} from "@welpco/domain";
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

const HoursCalendar = dynamic(() => import("./hours-calendar"), {
  ssr: false,
  loading: () => <Skeleton height={460} />,
});

const presets = Object.keys(WEEK_PRESETS) as (keyof typeof WEEK_PRESETS)[];

/** Monday-first weekday names, capitalised for use as row titles. */
function weekdayNames(locale: string, width: "short" | "long"): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width });
  // 2 January 2023 was a Monday.
  return WEEK_PRESETS.everyDay.map((_, day) => {
    const name = format.format(new Date(2023, 0, 2 + day)).replace(/\.$/, "");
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
  const dayNames = useMemo(() => weekdayNames(locale, "long"), [locale]);
  const shortNames = useMemo(() => weekdayNames(locale, "short"), [locale]);
  const [draft, setDraft] = useState<HoursDraft | null>(null);
  const [timeOff, setTimeOff] = useState<TimeOffAction | null>(null);
  const [view, setView] = useState<"groups" | "calendar" | "preview">("groups");
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [affected, setAffected] = useState(0);
  const busy = checking || save.isPending;
  const [justSaved, setJustSaved] = useState(false);
  const editor = groupedHours(schedule.data, draft);
  const { groups, minutes, days, dirty, valid, stale, errors, update } = editor;
  const blocked = stale || schedule.isError || !schedule.data || schedule.data.readOnly;

  function change(next: HoursDraft | null) {
    setDraft(next);
    setJustSaved(false);
    setCheckFailed(false);
    save.reset();
  }

  async function reviewHours() {
    if (blocked || !schedule.data || !update || busy) return;
    if (narrowsHours(schedule.data, update.timeSlots)) {
      setChecking(true);
      setCheckFailed(false);
      try {
        const visits = await getUpcomingBookings(todayLocalIso());
        const count = weeklyVisitImpact(schedule.data, update.timeSlots, visits.data);
        if (count) {
          setAffected(count);
          return;
        }
      } catch {
        setCheckFailed(true);
        return;
      } finally {
        setChecking(false);
      }
    }
    await handleSave();
  }

  async function handleSave() {
    setAffected(0);
    if (!update || blocked || busy) return;
    try {
      await save.mutateAsync(update);
      setDraft(null);
      setJustSaved(true);
    } catch {
      void schedule.refetch();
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
        lead={t(view === "preview" ? "grid.intro" : view === "calendar" ? "grid.weekly" : "lead")}
        status={status}
        footer={
          loading ? undefined : (
            <SaveFoot
              note={
                checkFailed ? t("grid.checkFailed") : dirty ? (valid ? t("unsaved") : t("fixErrors")) : justSaved ? t("saved") : null
              }
              tone={checkFailed ? "bad" : dirty ? (valid ? "muted" : "bad") : justSaved ? "good" : "muted"}
            >
              {draft ? (
                <Btn
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    change(null);
                  }}
                >
                  {t("discard")}
                </Btn>
              ) : null}
              <Btn
                onClick={() => void reviewHours()}
                loading={busy}
                disabled={blocked || !update || busy}
              >
                {checkFailed ? common("retry") : t("save")}
              </Btn>
            </SaveFoot>
          )
        }
      >
        {stale || schedule.data?.readOnly ? (
          <Callout tone="red" role="alert">{t(stale ? "stale" : "readOnly")}</Callout>
        ) : schedule.isError ? (
          <ErrorState message={common("loadError")} retryLabel={common("retry")} onRetry={() => void schedule.refetch()} />
        ) : saveError ? (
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
            <div className="nx-grid-switch">
              {(["groups", "calendar", "preview"] as const).map((mode) => (
                <button key={mode} type="button" aria-pressed={view === mode}
                  disabled={mode !== "groups" && !valid} onClick={() => setView(mode)}>
                  {t(`grid.${mode}`)}
                </button>
              ))}
            </div>
            <div className="nx-hours-overview">
              <p className="nx-week-summary" data-dirty={dirty} aria-live="polite">
                {!valid ? t("fixErrors") : !days ? t(schedule.data?.flexibleWithoutHours ? "flexibleHours" : "summaryEmpty")
                  : view === "preview" ? t("grid.base", { duration: hoursLabel(minutes) }) : t("summary", { days, duration: hoursLabel(minutes) })}
              </p>
              {draft && !stale && view !== "preview" ? (
                <Btn size="sm" variant="secondary" disabled={busy} onClick={() => change(draft.previous)}>
                  <Undo2 size={16} aria-hidden /> {t("undo")}
                </Btn>
              ) : null}
            </div>
            {view !== "groups" ? (
              <HoursCalendar key={view} welperId={userId} onTimeOff={setTimeOff} editor={editor} preview={view === "preview" ? schedule.data : undefined}
                disabled={!!blocked || busy} onChange={change} />
            ) : groups.map((group, index) => {
              const error = errors[index];
              const selected = selectedPreset(group.days);
              const edit = (patch: Partial<WeeklyGroup>) => change(editor.edit(index, patch));
              return (
                <fieldset className="nx-hours-group" key={index} disabled={blocked || busy}
                  aria-label={t("range", { number: index + 1 })}>
                  <div className="nx-hours-head">
                    <div className="nx-hours-presets">
                      {presets.map((key) => (
                        <button type="button" key={key} aria-pressed={selected === key}
                          onClick={() => edit({ days: [...WEEK_PRESETS[key]] })}>
                          {t(`presets.${key}`)}
                        </button>
                      ))}
                    </div>
                    <button type="button" className="nx-icon-btn" aria-label={t("removeRange", { number: index + 1 })}
                      onClick={() => change(editor.remove(index))}>
                      <Trash2 size={18} aria-hidden />
                    </button>
                  </div>
                  <div className="nx-hours-fields">
                    <div className="nx-hours-days">
                      {WEEK_PRESETS.everyDay.map((day, i) => (
                        <button type="button" key={day} aria-pressed={group.days.includes(day)} aria-label={dayNames[i]}
                          onClick={() => edit({ days: toggleWeekday(group.days, day) })}>
                          {shortNames[i]}
                        </button>
                      ))}
                    </div>
                    <div className="nx-hours-times">
                      {(["start", "end"] as const).map((field) => (
                        <label key={field}>
                          {t(field)}
                          <Input type="time" step={60} value={toInputTime(field === "start" ? group.startTime : group.endTime)}
                            aria-invalid={!!error && error.code !== "days"}
                            onChange={(event) => edit({ [field + "Time"]: fromInputTime(event.target.value, field) })} />
                        </label>
                      ))}
                    </div>
                  </div>
                  {error ? (
                    <span className="nx-error" role="alert">
                      {error.code === "overlap"
                        ? t("errors.overlap", { day: dayNames[apiDayToUi(error.day!)]! })
                        : t(`errors.${error.code}`)}
                    </span>
                  ) : null}
                </fieldset>
              );
            })}
            <div className="nx-hours-add">
              {view === "groups" && <Btn variant="secondary" disabled={blocked || busy || !valid} onClick={() => change(editor.add())}>
                <Plus size={18} aria-hidden /> {t("addSlot")}
              </Btn>}
              <span className="nx-muted">{t("protected")}</span>
            </div>
          </>
        )}
      </Panel>

      {affected > 0 && <ConfirmDialog open title={t("grid.reviewTitle")}
        description={t("grid.reviewMessage", { count: affected })}
        confirmLabel={t("save")} cancelLabel={t("grid.keepEditing")}
        onOpenChange={open => { if (!open) setAffected(0); }} onConfirm={handleSave} />}

      {loading ? null : (
        <TimeOffPanel
          action={timeOff} onAction={setTimeOff}
          calendarId={calendarId}
          province={profile?.serviceArea?.centerAddress?.stateProvince || undefined}
          country={profile?.serviceArea?.centerAddress?.country || "CA"}
        />
      )}
    </>
  );
}

/* ---------- time off ---------- */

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

function TimeOffDialog({ initial, calendarId, onClose }: {
  initial: TimeOffDraft; calendarId: string; onClose: () => void;
}) {
  const t = useTranslations("next.profile.panels.timeOff");
  const apiErrorMessage = useApiErrorMessage();
  const add = useAddAvailabilityException(calendarId);
  const [kind, setKind] = useState<"single" | "partial" | "rangeDays">(
    initial.startTime ? "partial" : initial.endDate && initial.endDate !== initial.date ? "rangeDays" : "single");
  const [date, setDate] = useState(initial.date ?? "");
  const [end, setEnd] = useState(initial.endDate ?? "");
  const [startTime, setStartTime] = useState(initial.startTime ?? "12:00");
  const [endTime, setEndTime] = useState(initial.endTime ?? "13:00");
  const [reason, setReason] = useState(initial.reason ?? "");
  const todayIso = todayLocalIso();
  const partial = kind === "partial";
  const endDate = kind === "rangeDays" ? end : date;
  const times = partial ? { startTime, endTime } : {};
  const checkDates = !!parseDateOnly(date) && !!parseDateOnly(endDate) && date >= todayIso && endDate >= date;
  const visits = useQuery({ ...welperWeekQuery(date, endDate), enabled: checkDates });
  const exceptions = useAvailabilityExceptions(calendarId);
  const review = reviewTimeOff({ date, endDate, ...times }, todayIso, calendarId,
    visits.data?.data ?? [], exceptions.data ?? []);
  const failed = visits.isError || exceptions.isError;
  const checking = visits.isPending || visits.isFetching || exceptions.isPending || exceptions.isFetching;
  const disabled = review.invalid || review.duplicate || checking || failed || add.isPending;
  const warning = !date || !endDate ? null : review.invalidDate ? "invalidDate" : review.invalid ? "invalidTime"
    : failed ? "failed" : checking ? "checking" : review.duplicate ? "duplicate" : review.overlap ? "overlap" : null;

  return (
    <Dialog open title={t("addOpen")} description={t("immediate")} busy={add.isPending}
      onOpenChange={(open) => { if (!open) onClose(); }}>
      <form className="nx-timeoff-form" onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        add.mutate({
          date: utcDate(date), endDate: endDate > date ? utcDate(endDate) : undefined,
          ...times, available: false, reason: reason.trim() || undefined,
        }, { onSuccess: onClose });
      }}>
        <div className="nx-grid-switch">
          {(["single", "partial", "rangeDays"] as const).map(option => (
            <button type="button" key={option} aria-pressed={kind === option} onClick={() => setKind(option)}>
              {t(option)}
            </button>
          ))}
        </div>
        <FormLine>
          <Field label={kind === "rangeDays" ? t("from") : t("date")} flex="1 1 145px">
            {({ id }) => <Input id={id} type="date" min={todayIso} value={date} required
              onChange={e => { setDate(e.target.value); if (end < e.target.value) setEnd(""); }} />}
          </Field>
          {kind === "rangeDays" && (
            <Field label={t("to")} flex="1 1 145px">
              {({ id }) => <Input id={id} type="date" min={date || todayIso} value={end} required
                onChange={e => setEnd(e.target.value)} />}
            </Field>
          )}
        </FormLine>
        {partial && (
          <FormLine>
            <Field label={t("startTime")} flex="1 1 110px">
              {({ id }) => <Input id={id} type="time" value={startTime} required onChange={e => setStartTime(e.target.value)} />}
            </Field>
            <Field label={t("endTime")} flex="1 1 110px">
              {({ id }) => <Input id={id} type="time" value={endTime} required onChange={e => setEndTime(e.target.value)} />}
            </Field>
          </FormLine>
        )}
        <Field label={t("reason")}>
          {({ id }) => <Input id={id} value={reason} maxLength={REASON_MAX}
            onChange={e => setReason(e.target.value)} placeholder={t("reasonPlaceholder")} />}
        </Field>
        {warning && <p role="status" className="nx-strong">{t(warning)}</p>}
        {failed && checkDates && <Btn type="button" variant="secondary" onClick={() => {
          void visits.refetch(); void exceptions.refetch();
        }}>{t("retry")}</Btn>}
        {add.isError && <Callout tone="red" role="alert">{apiErrorMessage(add.error)}</Callout>}
        <div className="nx-panel-actions">
          <Btn type="submit" loading={add.isPending} disabled={disabled}>
            {t(warning === "overlap" ? "saveAnyway" : "add")}
          </Btn>
          <Btn type="button" variant="secondary" disabled={add.isPending} onClick={onClose}>{t("cancel")}</Btn>
        </div>
      </form>
    </Dialog>
  );
}

function TimeOffPanel({
  action, onAction,
  calendarId,
  province,
  country,
}: {
  action: TimeOffAction | null;
  onAction: (action: TimeOffAction | null) => void;
  calendarId: string;
  province?: string;
  country: string;
}) {
  const t = useTranslations("next.profile.panels.timeOff");
  const locale = useLocale();
  const apiErrorMessage = useApiErrorMessage();
  const todayIso = todayLocalIso();
  const query = useAvailabilityExceptions(calendarId);
  const exceptions = query.data ?? [];
  const remove = useRemoveAvailabilityException(calendarId);
  const year = todayIso.slice(0, 4);
  const { data: holidays = [] } = useHolidays({
    countryCode: country,
    provinceCode: province ?? null,
    from: todayIso,
    to: `${Number(year) + 1}-01-31`,
  });

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        year: "numeric",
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
      const endRaw = toDateOnly(holiday.endDate ?? null);
      const end = endRaw && endRaw > date ? endRaw : date;
      if (upcoming.some(item => !item.available && !item.hours && item.from <= date && end <= item.to)) return [];
      return [{ id: holiday.id, name: holidayName(holiday.name, locale), date, end }];
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  const removing = action && "removeId" in action ? upcoming.find(item => item.id === action.removeId) : null;
  const close = () => onAction(null);

  return (
    <Panel Icon={CalendarOff} title={t("title")} lead={t("lead")}>
      {!calendarId ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("needsHours")}
        </p>
      ) : query.isPending ? <Skeleton height={60} /> : query.isError && !action ? (
        <Callout tone="red" role="alert">{t("failed")} <Btn variant="secondary" onClick={() => void query.refetch()}>{t("retry")}</Btn></Callout>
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
                    onClick={() => onAction({ removeId: item.id })}
                  >
                    <X size={18} strokeWidth={2} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="nx-panel-actions">
            <Btn variant="secondary" onClick={() => onAction({})}>
              <Plus size={18} strokeWidth={2} aria-hidden />
              {t("addOpen")}
            </Btn>
          </div>
          {action && !("removeId" in action) && (
            <TimeOffDialog initial={action} calendarId={calendarId} onClose={close} />
          )}
          {removing && (
            <ConfirmDialog open variant="danger" title={t("removeTitle")} confirmLabel={t("removeConfirm")} cancelLabel={t("cancel")}
              description={<>
                <strong>{[formatRange(removing.from, removing.to), removing.hours, removing.reason].filter(Boolean).join(" · ")}</strong>
                <p>{t("removeMessage")}</p>
                {remove.isError && <span role="alert">{apiErrorMessage(remove.error)}</span>}
              </>}
              pending={remove.isPending} onOpenChange={open => { if (!open) { remove.reset(); close(); } }}
              onConfirm={() => remove.mutate(removing.id, { onSuccess: close })} />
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
                    aria-label={t("holidayAria", {
                      name: holiday.name,
                      date: formatRange(holiday.date, holiday.end),
                    })}
                    onClick={() => onAction({ date: holiday.date, endDate: holiday.end, reason: holiday.name })}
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
