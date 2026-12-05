"use client";

import { Card } from "@welpco/ui/card";
import { Button } from "@welpco/ui/button";
import { TextField } from "@welpco/ui/text-field";
import { Box } from "@welpco/ui/box";
import { Flex } from "@welpco/ui/flex";
import { Heading } from "@welpco/ui/heading";
import { Text } from "@welpco/ui/text";
import { Callout } from "@welpco/ui/callout";
import { Checkbox } from "@welpco/ui/checkbox";
import { Dialog, DialogContent } from "@welpco/ui/dialog";
import { FORM_SPACING, SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { useState, useEffect } from "react";
import { Copy, Plus, X } from "lucide-react";

/** "HH:mm" string compare works for our slot ranges (always same calendar day). */
function isInvertedSlot(startTime: string, endTime: string): boolean {
  return endTime <= startTime;
}

export interface TimeSlot {
  dayOfWeek: number; // 0 = Sunday, 1 = Monday, etc.
  startTime: string; // HH:mm format
  endTime: string; // HH:mm format
}

export interface AvailabilitySchedule {
  timeSlots: TimeSlot[];
  recurringPattern: "daily" | "weekly" | "monthly";
  effectiveStartDate?: Date;
  effectiveEndDate?: Date;
}

/** Strings for the optional "Copy to…" action (`enableCopyDays`). */
export type TimeSlotCopyDaysLabels = {
  /** Button text on a day's row. */
  action: string;
  /** Accessible name of that button; receives the day's label and its index (0 = Sunday). */
  actionAria: (day: string, dayOfWeek: number) => string;
  title: string;
  /** Explains what will happen; receives the source day's label and its index (0 = Sunday). */
  message: (day: string, dayOfWeek: number) => string;
  daysLabel: string;
  selectAll: string;
  apply: string;
  cancel: string;
  /** Announced after the hours were copied. */
  done: string;
};

const DEFAULT_COPY_DAYS_LABELS: TimeSlotCopyDaysLabels = {
  action: "Copy to…",
  actionAria: (day) => `Copy ${day}'s hours to other days`,
  title: "Copy hours",
  message: (day) => `${day}'s hours will replace the hours on the days you pick.`,
  daysLabel: "Days to copy to",
  selectAll: "Select all",
  apply: "Copy hours",
  cancel: "Cancel",
  done: "Hours copied.",
};

export type TimeSlotAvailabilityLabels = {
  regularTitle: string;
  regularDescription: string;
  addSlotsTitle: string;
  addSlotsHint: string;
  startTime: string;
  endTime: string;
  addSlotsButton: string;
  currentSlotsTitle: string;
  to: string;
  removeSlotAria: string;
  emptyCallout: string;
  endAfterStart: string;
  /** Index 0 = Sunday … 6 = Saturday */
  dayNames: Record<number, string>;
  /** Only read when `enableCopyDays` is set; English defaults otherwise. */
  copyDays?: TimeSlotCopyDaysLabels;
};

export interface TimeSlotAvailabilityProps {
  defaultSchedule?: AvailabilitySchedule;
  loading?: boolean;
  onChange?: (schedule: AvailabilitySchedule) => void;
  labels?: TimeSlotAvailabilityLabels;
  /**
   * Show a "Copy to…" action on each day that copies its hours to other days.
   * Off by default: the editor renders exactly as before without it.
   */
  enableCopyDays?: boolean;
}

const DAYS_OF_WEEK = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

const emptySchedule: AvailabilitySchedule = {
  timeSlots: [],
  recurringPattern: "weekly",
};

export function TimeSlotAvailability({
  defaultSchedule,
  loading,
  onChange,
  labels,
  enableCopyDays = false,
}: TimeSlotAvailabilityProps) {
  const copyLabels = labels?.copyDays ?? DEFAULT_COPY_DAYS_LABELS;
  const endAfterStartMsg = labels?.endAfterStart ?? "End time must be after start time.";
  const [schedule, setSchedule] = useState<AvailabilitySchedule>(
    defaultSchedule || emptySchedule
  );

  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  // Controlled state for the new-slot Start/End inputs (was DOM lookup via getElementById,
  // which races when the component is remounted or rendered in two places).
  const [newStartTime, setNewStartTime] = useState("09:00");
  const [newEndTime, setNewEndTime] = useState("17:00");
  const [addSlotError, setAddSlotError] = useState<string | null>(null);
  // Track per-slot validation errors so users see why their edit is rejected
  // instead of silently saving an inverted slot that booking matching ignores.
  const [slotErrors, setSlotErrors] = useState<Record<number, string>>({});
  // "Copy to…" dialog: the source day (null when closed) and the picked targets.
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [copyTargets, setCopyTargets] = useState<number[]>([]);
  const [copyDone, setCopyDone] = useState(false);

  // Sync internal state when defaultSchedule changes (e.g. after load or refetch)
  const defaultSlotsKey = defaultSchedule
    ? JSON.stringify(defaultSchedule.timeSlots?.map((s) => ({ d: s.dayOfWeek, s: s.startTime, e: s.endTime })))
    : "";
  useEffect(() => {
    const next = defaultSchedule || emptySchedule;
    const nextSlots = next.timeSlots ?? [];
    setSchedule((prev) => {
      if (prev.timeSlots.length === nextSlots.length &&
          prev.timeSlots.every((s, i) => nextSlots[i] && s.dayOfWeek === nextSlots[i].dayOfWeek && s.startTime === nextSlots[i].startTime && s.endTime === nextSlots[i].endTime)) {
        return prev;
      }
      return { ...next, timeSlots: [...nextSlots] };
    });
    setSlotErrors({});
  }, [defaultSlotsKey]);

  const handleAddSlots = () => {
    if (selectedDays.length === 0) return;
    if (isInvertedSlot(newStartTime, newEndTime)) {
      setAddSlotError(endAfterStartMsg);
      return;
    }
    setAddSlotError(null);

    const newSlots: TimeSlot[] = selectedDays.map((day) => ({
      dayOfWeek: day,
      startTime: newStartTime,
      endTime: newEndTime,
    }));

    const updatedSchedule: AvailabilitySchedule = {
      ...schedule,
      timeSlots: [...schedule.timeSlots, ...newSlots],
    };

    setSchedule(updatedSchedule);
    onChange?.(updatedSchedule);
    setSelectedDays([]);
    setNewStartTime("09:00");
    setNewEndTime("17:00");
  };

  const handleRemoveTimeSlot = (index: number) => {
    const updatedSlots = schedule.timeSlots.filter((_, i) => i !== index);
    const updatedSchedule: AvailabilitySchedule = {
      ...schedule,
      timeSlots: updatedSlots,
    };
    setSchedule(updatedSchedule);
    onChange?.(updatedSchedule);
    // Re-key the error map after a removal so errors don't carry to the wrong slot.
    setSlotErrors((prev) => {
      const next: Record<number, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        const i = Number(k);
        if (i < index) next[i] = v;
        else if (i > index) next[i - 1] = v;
      }
      return next;
    });
  };

  const handleUpdateTimeSlot = (index: number, field: "startTime" | "endTime", value: string) => {
    const updatedSlots = [...schedule.timeSlots];
    const candidate = { ...updatedSlots[index], [field]: value };

    // Reflect the typed value visually so the input stays usable, but only
    // commit + emit if the slot is valid. Inverted slots never reach the BFF
    // (booking matcher in availability.service.ts:isSlotAvailable compares strings,
    // so end <= start would silently mean "never available").
    updatedSlots[index] = candidate;

    if (isInvertedSlot(candidate.startTime, candidate.endTime)) {
      setSlotErrors((prev) => ({ ...prev, [index]: endAfterStartMsg }));
      // Update local view (so the user sees what they typed) but do NOT emit.
      setSchedule({ ...schedule, timeSlots: updatedSlots });
      return;
    }

    setSlotErrors((prev) => {
      if (!(index in prev)) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });

    const updatedSchedule: AvailabilitySchedule = {
      ...schedule,
      timeSlots: updatedSlots,
    };
    setSchedule(updatedSchedule);
    onChange?.(updatedSchedule);
  };

  const openCopyDialog = (day: number) => {
    setCopyTargets([]);
    setCopyDone(false);
    setCopyFrom(day);
  };

  /** Replace the picked days' hours with the source day's, then save like any other edit. */
  const handleCopyDay = () => {
    if (copyFrom === null || copyTargets.length === 0) return;
    const source = schedule.timeSlots.filter((slot) => slot.dayOfWeek === copyFrom);
    const copiesFor = (day: number): TimeSlot[] =>
      source.map((slot) => ({ dayOfWeek: day, startTime: slot.startTime, endTime: slot.endTime }));
    // A day that already has hours keeps its place in the list; a day without any is added at the end.
    const placed = new Set<number>();
    const timeSlots: TimeSlot[] = [];
    for (const slot of schedule.timeSlots) {
      if (!copyTargets.includes(slot.dayOfWeek)) {
        timeSlots.push(slot);
      } else if (!placed.has(slot.dayOfWeek)) {
        placed.add(slot.dayOfWeek);
        timeSlots.push(...copiesFor(slot.dayOfWeek));
      }
    }
    for (const day of [...copyTargets].sort((x, y) => x - y)) {
      if (!placed.has(day)) timeSlots.push(...copiesFor(day));
    }
    const updatedSchedule: AvailabilitySchedule = {
      ...schedule,
      timeSlots,
    };
    setSchedule(updatedSchedule);
    onChange?.(updatedSchedule);
    setCopyFrom(null);
    setCopyDone(true);
  };

  const toggleDaySelection = (day: number) => {
    if (selectedDays.includes(day)) {
      setSelectedDays(selectedDays.filter((d) => d !== day));
    } else {
      setSelectedDays([...selectedDays, day]);
    }
  };

  const getDayLabel = (dayOfWeek: number) => {
    return labels?.dayNames[dayOfWeek] ?? DAYS_OF_WEEK.find((d) => d.value === dayOfWeek)?.label ?? "Unknown";
  };

  return (
    <Card
      size={{ initial: "2", sm: "4" }}
      variant="surface"
      style={{ width: "100%", maxWidth: "100%", minWidth: 0 }}
    >
      <Flex direction="column" gap="3" style={{ minWidth: 0 }}>
        <Box>
          <Heading size="4" mb="1">
            {labels?.regularTitle ?? "Regular schedule"}
          </Heading>
          <Text size="2" color="gray" highContrast>
            {labels?.regularDescription ??
              "Define when you're usually available (e.g. weekdays 9–5). This schedule repeats every week."}
          </Text>
        </Box>

        <Box mb="3">
          <Heading as="h3" size="3" mb="3">
            {labels?.addSlotsTitle ?? "Add time slots"}
          </Heading>
          <Flex direction="column" gap="3">
            <Text size="2" color="gray" highContrast>
              {labels?.addSlotsHint ?? "Select which days and times you're available:"}
            </Text>

            <Flex gap="2" wrap="wrap">
              {DAYS_OF_WEEK.map((day) => (
                <Flex key={day.value} align="center" gap="3">
                  <Checkbox
                    checked={selectedDays.includes(day.value)}
                    onCheckedChange={() => toggleDaySelection(day.value)}
                    disabled={loading}
                    id={`day-${day.value}`}
                    size="2"
                  />
                  <Text as="label" size="2" htmlFor={`day-${day.value}`}>
                    {labels?.dayNames[day.value] ?? day.label}
                  </Text>
                </Flex>
              ))}
            </Flex>

            {selectedDays.length > 0 && (
              <>
                <Flex
                  gap="3"
                  align={{ initial: "stretch", sm: "end" }}
                  direction={{ initial: "column", sm: "row" }}
                >
                  <Box style={{ flex: 1, minWidth: 0 }}>
                    <Text as="label" size="2" weight="medium" htmlFor="start-time-input" mb={FORM_SPACING.labelGap}>
                      {labels?.startTime ?? "Start time"}
                    </Text>
                    <TextField.Root
                      type="time"
                      size="2"
                      disabled={loading}
                      value={newStartTime}
                      onChange={(e) => {
                        setNewStartTime(e.target.value);
                        if (addSlotError) setAddSlotError(null);
                      }}
                      id="start-time-input"
                      aria-invalid={addSlotError ? "true" : undefined}
                      aria-describedby={addSlotError ? "add-slot-error" : undefined}
                    />
                  </Box>
                  <Box style={{ flex: 1, minWidth: 0 }}>
                    <Text as="label" size="2" weight="medium" htmlFor="end-time-input" mb={FORM_SPACING.labelGap}>
                      {labels?.endTime ?? "End time"}
                    </Text>
                    <TextField.Root
                      type="time"
                      size="2"
                      disabled={loading}
                      value={newEndTime}
                      onChange={(e) => {
                        setNewEndTime(e.target.value);
                        if (addSlotError) setAddSlotError(null);
                      }}
                      id="end-time-input"
                      aria-invalid={addSlotError ? "true" : undefined}
                      aria-describedby={addSlotError ? "add-slot-error" : undefined}
                    />
                  </Box>
                  <Button
                    type="button"
                    size="2"
                    color={SEMANTIC_COLOR.primary}
                    onClick={handleAddSlots}
                    disabled={loading}
                  >
                    <Flex align="center" gap="2">
                      <Plus style={{ width: "16px", height: "16px" }} />
                      {labels?.addSlotsButton ?? "Add slots"}
                    </Flex>
                  </Button>
                </Flex>
                {addSlotError && (
                  <Text id="add-slot-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>
                    {addSlotError}
                  </Text>
                )}
              </>
            )}
          </Flex>
        </Box>

        {schedule.timeSlots.length > 0 && (
          <Box mb="3">
            <Heading as="h3" size="3" mb="3">
              {labels?.currentSlotsTitle ?? "Current time slots"}
            </Heading>
            <Flex direction="column" gap="2">
              {schedule.timeSlots.map((slot, index) => {
                const slotErr = slotErrors[index];
                const errId = slotErr ? `slot-${index}-error` : undefined;
                // One copy action per day, on its first row; it copies all of the day's ranges.
                const showCopy =
                  enableCopyDays &&
                  schedule.timeSlots.findIndex((s) => s.dayOfWeek === slot.dayOfWeek) === index;
                return (
                  <Card key={index} size="2" variant="surface">
                    <Flex direction="column" gap="2">
                      <Flex
                        align={{ initial: "stretch", sm: "center" }}
                        direction={{ initial: "column", sm: "row" }}
                        gap="3"
                        style={{ minWidth: 0 }}
                      >
                        <Text
                          size="2"
                          weight="bold"
                          style={{ minWidth: "100px", flexShrink: 0 }}
                        >
                          {getDayLabel(slot.dayOfWeek)}
                        </Text>
                        <Flex
                          gap="2"
                          align="center"
                          style={{ flex: "1 1 auto", minWidth: 0, width: "100%" }}
                        >
                          <Flex
                            gap="2"
                            align="center"
                            style={{ flex: "1 1 auto", minWidth: 0 }}
                          >
                            <Box style={{ flex: "1 1 120px", minWidth: 0 }}>
                              <TextField.Root
                                type="time"
                                size="2"
                                value={slot.startTime}
                                onChange={(e) =>
                                  handleUpdateTimeSlot(index, "startTime", e.target.value)
                                }
                                disabled={loading}
                                aria-label={`${getDayLabel(slot.dayOfWeek)} start time`}
                                aria-invalid={slotErr ? "true" : undefined}
                                aria-describedby={errId}
                                style={{ width: "100%", minWidth: 0 }}
                              />
                            </Box>
                            <Text size="2" color="gray" highContrast style={{ flexShrink: 0 }}>
                              {labels?.to ?? "to"}
                            </Text>
                            <Box style={{ flex: "1 1 120px", minWidth: 0 }}>
                              <TextField.Root
                                type="time"
                                size="2"
                                value={slot.endTime}
                                onChange={(e) =>
                                  handleUpdateTimeSlot(index, "endTime", e.target.value)
                                }
                                disabled={loading}
                                aria-label={`${getDayLabel(slot.dayOfWeek)} end time`}
                                aria-invalid={slotErr ? "true" : undefined}
                                aria-describedby={errId}
                                style={{ width: "100%", minWidth: 0 }}
                              />
                            </Box>
                          </Flex>
                          <Button
                            type="button"
                            variant="ghost"
                            color={SEMANTIC_COLOR.danger}
                            size="2"
                            onClick={() => handleRemoveTimeSlot(index)}
                            disabled={loading}
                            aria-label={labels?.removeSlotAria ?? "Remove time slot"}
                          >
                            <X aria-hidden="true" style={{ width: "16px", height: "16px" }} />
                          </Button>
                        </Flex>
                      </Flex>
                      {showCopy && (
                        <Flex justify="end">
                          <Button
                            type="button"
                            variant="soft"
                            color="gray"
                            size="1"
                            onClick={() => openCopyDialog(slot.dayOfWeek)}
                            // Hours that are not valid yet are not saved, so they are not copied either.
                            disabled={loading || Object.keys(slotErrors).length > 0}
                            aria-label={copyLabels.actionAria(getDayLabel(slot.dayOfWeek), slot.dayOfWeek)}
                          >
                            <Copy aria-hidden="true" style={{ width: "14px", height: "14px" }} />
                            {copyLabels.action}
                          </Button>
                        </Flex>
                      )}
                      {slotErr && (
                        <Text id={errId} size="1" role="alert" color={SEMANTIC_COLOR.danger}>
                          {slotErr}
                        </Text>
                      )}
                    </Flex>
                  </Card>
                );
              })}
            </Flex>
            {enableCopyDays && (
              <Text as="div" size="1" color="gray" role="status" mt="2">
                {copyDone ? copyLabels.done : null}
              </Text>
            )}
          </Box>
        )}

        {schedule.timeSlots.length === 0 && (
          <Callout.Root color="gray" variant="surface">
            <Callout.Text>
              {labels?.emptyCallout ??
                "No time slots defined. Add time slots to set your availability."}
            </Callout.Text>
          </Callout.Root>
        )}
      </Flex>

      {enableCopyDays && (
        <Dialog
          open={copyFrom !== null}
          onOpenChange={(open) => {
            if (!open) setCopyFrom(null);
          }}
        >
          <DialogContent
            maxWidth="420px"
            title={copyLabels.title}
            description={copyFrom === null ? undefined : copyLabels.message(getDayLabel(copyFrom), copyFrom)}
            closeButtonLabel={copyLabels.cancel}
          >
            {(() => {
              const targetDays = DAYS_OF_WEEK.filter((day) => day.value !== copyFrom);
              const allPicked = copyTargets.length === targetDays.length;
              return (
                <Flex direction="column" gap="3">
                  <Text as="label" size="2" weight="medium">
                    <Flex align="center" gap="2">
                      <Checkbox
                        size="2"
                        checked={allPicked ? true : copyTargets.length > 0 ? "indeterminate" : false}
                        onCheckedChange={() =>
                          setCopyTargets(allPicked ? [] : targetDays.map((day) => day.value))
                        }
                      />
                      {copyLabels.selectAll}
                    </Flex>
                  </Text>
                  <Flex direction="column" gap="2" role="group" aria-label={copyLabels.daysLabel}>
                    {targetDays.map((day) => (
                      <Text as="label" size="2" key={day.value}>
                        <Flex align="center" gap="2">
                          <Checkbox
                            size="2"
                            checked={copyTargets.includes(day.value)}
                            onCheckedChange={(checked) =>
                              setCopyTargets((prev) =>
                                checked === true
                                  ? [...prev.filter((d) => d !== day.value), day.value]
                                  : prev.filter((d) => d !== day.value),
                              )
                            }
                          />
                          {getDayLabel(day.value)}
                        </Flex>
                      </Text>
                    ))}
                  </Flex>
                  <Flex justify="end" gap="3" wrap="wrap" mt="2">
                    <Button
                      type="button"
                      variant="soft"
                      color="gray"
                      size="2"
                      onClick={() => setCopyFrom(null)}
                    >
                      {copyLabels.cancel}
                    </Button>
                    <Button
                      type="button"
                      size="2"
                      color={SEMANTIC_COLOR.primary}
                      onClick={handleCopyDay}
                      disabled={copyTargets.length === 0}
                    >
                      {copyLabels.apply}
                    </Button>
                  </Flex>
                </Flex>
              );
            })()}
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}
