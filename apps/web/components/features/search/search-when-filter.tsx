"use client";

import { useSyncExternalStore } from "react";
import { Box, Button, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { FORM_SPACING, SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { todayIso, whenFilterError, type WhenFilter } from "@/lib/search/when-filter";

export interface SearchWhenFilterProps {
  value: WhenFilter;
  onChange: (next: WhenFilter) => void;
}

const subscribeNever = () => () => {};

/** Date and optional time window for welper search. Times unlock once a date is picked. */
export function SearchWhenFilter({ value, onChange }: SearchWhenFilterProps) {
  const t = useTranslations("dashboard.search.when");
  // Server and first client render must agree, so "today" is only known after mount.
  const minDate = useSyncExternalStore(subscribeNever, todayIso, () => undefined);

  const error = whenFilterError(value);
  const hasDate = !!value.date;
  const field = (id: string, label: string, input: React.ReactNode) => (
    <Box style={{ flex: "1 1 140px", minWidth: 0 }}>
      <Text as="label" htmlFor={id} size="2" weight="medium" mb={FORM_SPACING.labelGap} style={{ display: "block" }}>
        {label}
      </Text>
      {input}
    </Box>
  );

  return (
    <Flex direction="column" gap="2" role="group" aria-labelledby="search-when-title" style={{ width: "100%" }}>
      <Flex align="center" justify="between" gap="3">
        <Text id="search-when-title" size="3" weight="medium">
          {t("title")}
        </Text>
        {hasDate && (
          <Button
            variant="ghost"
            color="gray"
            size="2"
            onClick={() => onChange({ date: "", startTime: "", endTime: "" })}
          >
            {t("clear")}
          </Button>
        )}
      </Flex>
      <Flex gap="3" wrap="wrap" align="end">
        {field(
          "search-when-date",
          t("date"),
          <TextField.Root
            id="search-when-date"
            type="date"
            size="3"
            min={minDate}
            value={value.date}
            onChange={(e) =>
              onChange(
                e.target.value
                  ? { ...value, date: e.target.value }
                  : { date: "", startTime: "", endTime: "" },
              )
            }
          />,
        )}
        {field(
          "search-when-start",
          t("from"),
          <TextField.Root
            id="search-when-start"
            type="time"
            size="3"
            step={900}
            disabled={!hasDate}
            value={value.startTime}
            aria-invalid={error ? true : undefined}
            aria-describedby="search-when-hint"
            onChange={(e) => onChange({ ...value, startTime: e.target.value })}
          />,
        )}
        {field(
          "search-when-end",
          t("to"),
          <TextField.Root
            id="search-when-end"
            type="time"
            size="3"
            step={900}
            disabled={!hasDate}
            value={value.endTime}
            aria-invalid={error ? true : undefined}
            aria-describedby="search-when-hint"
            onChange={(e) => onChange({ ...value, endTime: e.target.value })}
          />,
        )}
      </Flex>
      {hasDate && (
        <Text
          id="search-when-hint"
          size="2"
          color={error ? SEMANTIC_COLOR.danger : "gray"}
          role={error ? "alert" : undefined}
        >
          {error === "incomplete" ? t("incomplete") : error === "order" ? t("order") : t("hint")}
        </Text>
      )}
    </Flex>
  );
}
