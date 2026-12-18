"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Star } from "lucide-react";

import "./stars.css";

/** A rating shown as five stars (read-only). */
export function Stars({ value, size = 16, label }: { value: number; size?: number; label?: string }) {
  const rounded = Math.round(value);
  return (
    <span className="nx-stars" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} size={size} className="nx-star" data-on={star <= rounded} fill="currentColor" aria-hidden />
      ))}
    </span>
  );
}

/**
 * Pick one to five stars. One radio group: arrows move and choose, Home/End
 * jump to the ends, and `caption` names the current choice under the stars.
 */
export function StarsInput({
  value,
  onChange,
  labelledBy,
  starLabel,
  caption,
  invalid,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  labelledBy: string;
  /** Accessible name of each star: "Rate 4 stars". */
  starLabel: (count: number) => string;
  /** The word for a rating ("Good"), or the prompt when nothing is chosen (0). */
  caption?: (value: number) => string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const shown = hovered ?? value;

  function selectRating(next: number) {
    onChange(next);
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    // Echo the native star ripple only on a choice, never while hovering or reading a review.
    refs.current.forEach((button, index) => {
      const star = button?.querySelector("svg");
      if (!star) return;
      star.getAnimations().forEach((animation) => animation.cancel());
      if (index < next) {
        star.animate(
          [{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }],
          { duration: 210, delay: index * 32, easing: "ease-out" },
        );
      }
    });
  }

  function chooseAndFocus(next: number) {
    selectRating(next);
    refs.current[next - 1]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, star: number) {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      chooseAndFocus(Math.min(5, star + 1));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      chooseAndFocus(Math.max(1, star - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      chooseAndFocus(1);
    } else if (event.key === "End") {
      event.preventDefault();
      chooseAndFocus(5);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      selectRating(star);
    }
  }

  return (
    <div className="nx-stars-input">
      <div
        className="nx-stars-input-row"
        role="radiogroup"
        aria-labelledby={labelledBy}
        aria-required="true"
        aria-invalid={invalid || undefined}
        onMouseLeave={() => setHovered(null)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const checked = value === star;
          return (
            <button
              key={star}
              ref={(el) => {
                refs.current[star - 1] = el;
              }}
              type="button"
              role="radio"
              className="nx-stars-input-star"
              data-on={star <= shown}
              aria-checked={checked}
              aria-label={starLabel(star)}
              tabIndex={checked || (!value && star === 1) ? 0 : -1}
              disabled={disabled}
              onClick={() => selectRating(star)}
              onMouseEnter={() => setHovered(star)}
              onKeyDown={(event) => onKeyDown(event, star)}
            >
              <Star size={34} fill={star <= shown ? "var(--amber-9, #e2a300)" : "none"} aria-hidden />
            </button>
          );
        })}
      </div>
      {caption ? (
        <span className="nx-stars-input-caption" data-empty={shown === 0} aria-hidden>
          {caption(shown)}
        </span>
      ) : null}
    </div>
  );
}
