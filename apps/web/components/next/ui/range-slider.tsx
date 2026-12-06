"use client";

import { useRef, type CSSProperties } from "react";

import "./range-slider.css";

/**
 * A two-handle range (low and high) built on two native range inputs, so
 * keyboard, touch and screen readers work as they do on any slider.
 */
export function RangeSlider({
  value,
  onChange,
  onCommit,
  min,
  max,
  step = 1,
  thumbLabels,
  valueText,
  active = true,
  disabled,
}: {
  value: [number, number];
  onChange: (next: [number, number]) => void;
  /** Called when a drag or key press ends, with the settled range. */
  onCommit?: (next: [number, number]) => void;
  min: number;
  max: number;
  step?: number;
  thumbLabels: [string, string];
  valueText?: (amount: number) => string;
  /** False while the range is the full span (nothing filtered). */
  active?: boolean;
  disabled?: boolean;
}) {
  const [low, high] = value;
  const span = Math.max(1, max - min);
  const style = {
    "--nx-range-from": `${((low - min) / span) * 100}%`,
    "--nx-range-to": `${((high - min) / span) * 100}%`,
  } as CSSProperties;
  // Commit only after a real change, so tabbing through doesn't re-run a search.
  const dirty = useRef(false);
  const change = (next: [number, number]) => {
    dirty.current = true;
    onChange(next);
  };
  const commit = () => {
    if (!dirty.current) return;
    dirty.current = false;
    onCommit?.([low, high]);
  };
  const shared = {
    min,
    max,
    step,
    disabled,
    className: "nx-range-input",
    onPointerUp: commit,
    onKeyUp: commit,
    onBlur: commit,
  };

  return (
    <div className="nx-range" data-active={active} style={style}>
      <span className="nx-range-track" aria-hidden />
      <input
        type="range"
        {...shared}
        value={low}
        aria-label={thumbLabels[0]}
        aria-valuetext={valueText?.(low)}
        // Near the top end the low handle must stay reachable above the high one.
        style={{ zIndex: low > max - step * 2 ? 3 : 2 }}
        onChange={(event) => change([Math.min(Number(event.target.value), high), high])}
      />
      <input
        type="range"
        {...shared}
        value={high}
        aria-label={thumbLabels[1]}
        aria-valuetext={valueText?.(high)}
        style={{ zIndex: 2 }}
        onChange={(event) => change([low, Math.max(Number(event.target.value), low)])}
      />
    </div>
  );
}
