"use client";

import { usePathname } from "next/navigation";
import { adminSection } from "@/lib/admin-nav";
import { QueueBackLink } from "./queue-navigation";
import styles from "./collection.module.css";

export function SectionReturn() {
  const path = usePathname();
  const section = adminSection(path);
  if (!section || section.href === path) return null;
  return <QueueBackLink href={section.href} className={styles.soft}>← {section.label}</QueueBackLink>;
}
