"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Check, ListFilter } from "lucide-react";
import type { serviceSelection } from "@welpco/domain";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import styles from "./service-choices.module.css";

export function ServiceChoices({ selection, onChange }: {
  selection: ReturnType<typeof serviceSelection>;
  onChange: (id?: string) => void;
}) {
  const display = useCategoryDisplayName();
  const t = useTranslations("dashboard.search.filters");
  const sheet = useRef<HTMLDialogElement>(null);
  const { parent, children, selected, toggle } = selection;
  if (!parent || !children.length) return null;

  const label = display(parent.name);
  const options = [parent, ...children].map((item) => {
    const all = item.id === parent.id;
    const active = all ? !selected.length : selected.some((s) => s.id === item.id);
    return (
      <button key={item.id} type="button" aria-pressed={active}
        onClick={() => onChange(all ? parent.id : toggle(item.id))}>
        {active && <Check size={16} aria-hidden />}
        {all ? t("allInCategory", { category: label }) : display(item.name)}
      </button>
    );
  });
  return (
    <div className={styles.services} role="group" aria-label={label}>
      <button type="button" className={styles.more} aria-haspopup="dialog"
        aria-label={t("serviceCategoryAria")} onClick={() => sheet.current?.showModal()}>
        <ListFilter size={18} aria-hidden />{selected.length || null}
      </button>
      <div className={styles.row} key={parent.id}>{options}</div>
      <dialog ref={sheet} aria-label={label}>
        <strong>{label}</strong>
        <div className={styles.wrap}>{options}</div>
        <button type="button" className={styles.done} onClick={() => sheet.current?.close()}>
          {t("showMatches")}
        </button>
      </dialog>
    </div>
  );
}
