"use client";

import { Children, Fragment, isValidElement, type ReactNode } from "react";
import * as RadixSelect from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";

import { getPortalRoot } from "@/components/next/lib/portal-root";
import { cx } from "@/components/next/ui";

import "./select.css";

/** The list can't hold an item with an empty value, so "" travels under this name. */
const EMPTY = "__nx_empty__";

interface Choice {
  value: string;
  label: ReactNode;
  disabled: boolean;
}

interface OptionProps {
  value?: string | number;
  disabled?: boolean;
  children?: ReactNode;
}

/** Reads `<option>` children (arrays and fragments included) into a flat list. */
function readChoices(children: ReactNode): Choice[] {
  const choices: Choice[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const props = child.props as OptionProps;
    if (child.type === Fragment) {
      choices.push(...readChoices(props.children));
      return;
    }
    if (child.type !== "option") return;
    choices.push({ value: String(props.value ?? ""), label: props.children, disabled: !!props.disabled });
  });
  return choices;
}

/**
 * The v2 dropdown: a field-sized button that opens a styled list. It takes the
 * same `<option>` children as a native select, so call sites stay readable:
 * a disabled option with an empty value is the placeholder; an enabled one
 * ("Any category") is a normal choice.
 */
export function Select({
  id,
  value,
  onChange,
  children,
  placeholder,
  disabled,
  required,
  name,
  autoComplete,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  placeholder?: ReactNode;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  autoComplete?: string;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const choices = readChoices(children);
  const hint = choices.find((choice) => choice.value === "" && choice.disabled);
  const items = choices.filter((choice) => choice !== hint);
  const selected = items.find((choice) => choice.value === value);
  // An unknown or empty value shows the placeholder instead of a blank field.
  const inner = selected ? (selected.value === "" ? EMPTY : selected.value) : "";

  return (
    <RadixSelect.Root
      value={inner}
      onValueChange={(next) => onChange(next === EMPTY ? "" : next)}
      disabled={disabled}
      required={required}
      name={name}
      autoComplete={autoComplete}
    >
      <RadixSelect.Trigger
        id={id}
        className={cx("nx-input nx-select", className)}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid || undefined}
      >
        <span className="nx-select-value">
          <RadixSelect.Value placeholder={placeholder ?? hint?.label}>{selected?.label}</RadixSelect.Value>
        </span>
        <RadixSelect.Icon className="nx-select-icon">
          <ChevronDown size={20} aria-hidden />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal container={getPortalRoot()}>
        <RadixSelect.Content className="nx-select-list" position="popper" align="start" sideOffset={6} collisionPadding={12}>
          <RadixSelect.ScrollUpButton className="nx-select-scroll">
            <ChevronUp size={18} aria-hidden />
          </RadixSelect.ScrollUpButton>
          <RadixSelect.Viewport className="nx-select-viewport">
            {items.map((choice) => (
              <RadixSelect.Item
                key={choice.value}
                value={choice.value === "" ? EMPTY : choice.value}
                disabled={choice.disabled}
                className="nx-select-item"
              >
                <RadixSelect.ItemText>{choice.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className="nx-select-check">
                  <Check size={18} strokeWidth={2.4} aria-hidden />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
          <RadixSelect.ScrollDownButton className="nx-select-scroll">
            <ChevronDown size={18} aria-hidden />
          </RadixSelect.ScrollDownButton>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
