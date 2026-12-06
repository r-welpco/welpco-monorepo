"use client";

import { Field, Input } from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import type { QuestionFieldLabels } from "@/lib/i18n/question-field-labels";
import { useServiceQuestionCopy } from "@/lib/i18n/service-question-copy";
import type { ServiceQuestion } from "@/lib/services/booking-service";
import { matchesQuestionType } from "@/lib/services/service-questions-utils";

import "./question-field.css";

function Required() {
  return (
    <span className="nx-required" aria-hidden>
      {" "}
      *
    </span>
  );
}

/**
 * One service question (how many dogs, which room, …) as a v2 field. The
 * stored answer keeps the same shape as before: text, a number, or a boolean.
 */
export function QuestionField({
  sq,
  value,
  onChange,
  labels,
}: {
  sq: ServiceQuestion;
  value: string | number | boolean | undefined;
  onChange: (value: string | number | boolean) => void;
  labels: QuestionFieldLabels;
}) {
  const copy = useServiceQuestionCopy();
  const question = copy.translateQuestion(sq.question);
  const required = sq.isRequired;
  const fieldId = `q-${question.id}`;
  const text = value !== undefined && value !== null ? String(value) : "";
  const label = (
    <>
      {question.label}
      {required ? <Required /> : null}
    </>
  );
  const is = (type: Parameters<typeof matchesQuestionType>[1]) => matchesQuestionType(question.type, type);

  if (is("BOOLEAN")) {
    const labelId = `${fieldId}-label`;
    const helpId = question.helpText ? `${fieldId}-help` : undefined;
    return (
      <div className="nx-field">
        <span id={labelId} className="nx-label">
          {label}
        </span>
        <div
          className="nx-yesno"
          role="group"
          aria-labelledby={labelId}
          aria-describedby={helpId}
        >
          {([true, false] as const).map((option) => (
            <button
              key={String(option)}
              type="button"
              className="nx-yesno-option"
              aria-pressed={value === option}
              onClick={() => onChange(option)}
            >
              {option ? labels.yes : labels.no}
            </button>
          ))}
        </div>
        {question.helpText ? (
          <span id={helpId} className="nx-hint">
            {question.helpText}
          </span>
        ) : null}
      </div>
    );
  }

  const entityPlaceholder =
    question.placeholder ??
    (question.entityType === "CHILD"
      ? labels.entityChild
      : question.entityType === "PERSON"
        ? labels.entityPerson
        : question.entityType === "PET"
          ? labels.entityPet
          : labels.entityDefault);

  return (
    <Field label={label} hint={question.helpText ?? undefined} htmlFor={fieldId}>
      {({ id, describedBy }) => {
        const shared = {
          id,
          required,
          "aria-required": required || undefined,
          "aria-describedby": describedBy,
        };
        if (is("CHOICE")) {
          return (
            <Select {...shared} value={text} onChange={(next) => onChange(next)}>
              <option value="" disabled>
                {labels.select}
              </option>
              {question.options?.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          );
        }
        if (is("NUMBER")) {
          return (
            <Input
              {...shared}
              className="nx-q-short"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={text}
              placeholder={question.placeholder ?? undefined}
              onChange={(event) => {
                const raw = event.target.value;
                if (raw === "") {
                  onChange("");
                  return;
                }
                // Keep the stored answer a number: ignore anything that isn't one.
                const parsed = Number(raw);
                if (!Number.isNaN(parsed)) onChange(parsed);
              }}
            />
          );
        }
        if (is("DATE") || is("TIME")) {
          return (
            <Input
              {...shared}
              className="nx-q-short"
              type={is("DATE") ? "date" : "time"}
              value={text}
              onChange={(event) => onChange(event.target.value)}
            />
          );
        }
        return (
          <Input
            {...shared}
            type="text"
            value={text}
            placeholder={is("ENTITY_REFERENCE") ? entityPlaceholder : (question.placeholder ?? undefined)}
            onChange={(event) => onChange(event.target.value)}
          />
        );
      }}
    </Field>
  );
}
