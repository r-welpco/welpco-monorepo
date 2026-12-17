"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";

/** Keep the same form mounted so edits survive resizing and validation. */
export function SearchEditor({ compact, postal, category, children }: {
  compact: boolean;
  postal?: string;
  category?: string | null;
  children: ReactNode;
}) {
  const t = useTranslations("next.search");
  const [editing, setEditing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  return (
    <div className="nx-search-editor" data-compact={compact && !editing}>
      <button ref={editButton} type="button" className="nx-card nx-search-edit" aria-controls={id}
        onClick={() => {
          setEditing(true);
          requestAnimationFrame(() => panel.current?.querySelector("input")?.focus());
        }}>
        <Search size={18} aria-hidden />
        <span>{[postal || t("currentArea"), category].filter(Boolean).join(" · ")}</span>
        <strong>{t("editSearch")}</strong>
      </button>
      <div ref={panel} id={id} onSubmitCapture={() => {
        setEditing(false);
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) editButton.current?.focus();
        });
      }}>{children}</div>
    </div>
  );
}
