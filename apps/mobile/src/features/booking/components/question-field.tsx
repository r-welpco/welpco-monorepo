import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { ServiceQuestion } from "@welpco/api-client/services/booking-service";
import { matchesQuestionType } from "@welpco/api-client/services/service-questions-utils";
import {
  ChoiceCard,
  ChoiceGroup,
  DateField,
  FORM_SPACING,
  Select,
  Text,
  TextField,
  TimeField,
} from "@welpco/ui-native";
import { parseDateOnly, todayLocalIso } from "@welpco/domain";
import { useTranslations } from "@/i18n";
import type { AnswerValue } from "../draft";
import { useDateLocale } from "../format";

/** Choice questions with this many options or fewer show as cards; more use a picker sheet. */
const INLINE_CHOICE_LIMIT = 4;

export interface QuestionFieldProps {
  /** Already translated (`copy.translateQuestion`). */
  sq: ServiceQuestion;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  error?: string | null;
}

/** One service question, rendered with the native control for its type. */
export function QuestionField({ sq, value, onChange, error }: QuestionFieldProps) {
  const t = useTranslations("dashboard.questionField");
  const tb = useTranslations("mobile.booking.service");
  const tf = useTranslations("mobile.booking.flow");
  const tc = useTranslations("mobile.shell.common");
  const dateLocale = useDateLocale();
  const { question, isRequired } = sq;
  const label = question.label;
  const helper = question.helpText ?? undefined;
  const text = value === undefined || value === null ? "" : String(value);

  if (matchesQuestionType(question.type, "BOOLEAN") || matchesQuestionType(question.type, "CHOICE")) {
    const options = matchesQuestionType(question.type, "BOOLEAN")
      ? [
          { value: "true", label: t("yes") },
          { value: "false", label: t("no") },
        ]
      : (question.options ?? []).map((o) => ({ value: o.value, label: o.label }));
    const selected =
      typeof value === "boolean" ? String(value) : typeof value === "string" ? value : null;
    const commit = (v: string) =>
      onChange(matchesQuestionType(question.type, "BOOLEAN") ? v === "true" : v);

    if (options.length > INLINE_CHOICE_LIMIT) {
      return (
        <Select
          label={label}
          required={isRequired}
          helper={helper}
          error={error}
          value={selected}
          onChange={commit}
          options={options}
          placeholder={t("select")}
          closeLabel={tf("close")}
        />
      );
    }

    return (
      <View>
        <Text size="2" weight="medium" style={styles.label}>
          {label}
          {isRequired ? (
            <Text size="2" weight="medium" color="danger" accessibilityElementsHidden importantForAccessibility="no">
              {" *"}
            </Text>
          ) : null}
        </Text>
        {helper ? (
          <Text size="2" color="muted" style={styles.label}>
            {helper}
          </Text>
        ) : null}
        <ChoiceGroup accessibilityLabel={label} error={error}>
          {options.map((o) => (
            <ChoiceCard key={o.value} title={o.label} selected={selected === o.value} onPress={() => commit(o.value)} />
          ))}
        </ChoiceGroup>
      </View>
    );
  }

  if (matchesQuestionType(question.type, "DATE")) {
    return (
      <DateField
        label={label}
        required={isRequired}
        helper={helper}
        error={error}
        value={typeof value === "string" && parseDateOnly(value) ? value : null}
        onChange={onChange}
        placeholder={question.placeholder ?? tb("datePlaceholder")}
        locale={dateLocale}
        doneLabel={tc("done")}
        initialPickerDate={parseDateOnly(todayLocalIso()) ?? undefined}
      />
    );
  }

  if (matchesQuestionType(question.type, "TIME")) {
    return (
      <TimeField
        label={label}
        required={isRequired}
        helper={helper}
        error={error}
        value={typeof value === "string" && /^\d{2}:\d{2}$/.test(value) ? value : null}
        onChange={onChange}
        placeholder={question.placeholder ?? tb("timePlaceholder")}
        locale={dateLocale}
        doneLabel={tc("done")}
      />
    );
  }

  if (matchesQuestionType(question.type, "NUMBER")) {
    return (
      <NumberQuestion
        label={label}
        required={isRequired}
        helper={helper}
        error={error}
        value={value}
        placeholder={question.placeholder}
        onChange={onChange}
      />
    );
  }

  const entityPlaceholder = matchesQuestionType(question.type, "ENTITY_REFERENCE")
    ? question.entityType === "CHILD"
      ? t("entityChild")
      : question.entityType === "PERSON"
        ? t("entityPerson")
        : question.entityType === "PET"
          ? t("entityPet")
          : t("entityDefault")
    : undefined;

  // TEXT and ENTITY_REFERENCE (free text describing the child, person or pet).
  return (
    <TextField
      label={label}
      required={isRequired}
      helper={helper}
      error={error}
      value={text}
      onChangeText={onChange}
      placeholder={question.placeholder ?? entityPlaceholder}
      autoCapitalize="sentences"
      returnKeyType="done"
    />
  );
}

/** Keeps what the customer typed; reports a number once it parses (a string otherwise, which fails validation). */
function NumberQuestion({
  label,
  required,
  helper,
  error,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  required: boolean;
  helper?: string;
  error?: string | null;
  value: AnswerValue | undefined;
  placeholder?: string;
  onChange: (value: AnswerValue) => void;
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value));

  // Answers reset when the service type changes.
  useEffect(() => {
    if (value === undefined) setText("");
  }, [value]);

  return (
    <TextField
      label={label}
      required={required}
      helper={helper}
      error={error}
      value={text}
      placeholder={placeholder}
      keyboardType="number-pad"
      returnKeyType="done"
      onChangeText={(next) => {
        const cleaned = next.replace(/[^0-9]/g, "");
        setText(cleaned);
        onChange(cleaned === "" ? "" : Number(cleaned));
      }}
    />
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: FORM_SPACING.labelGap },
});
