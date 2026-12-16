import type { ReactNode } from "react";
import styles from "../disputes.module.css";

export function CaseWorkspace({ children, summary, decision }: {
  children: ReactNode;
  summary: ReactNode;
  decision: ReactNode;
}) {
  return <>
    <div className={styles.payment}>{summary}</div>
    <div className={styles.workspace}>
      <div className={styles.investigation}>{children}</div>
      <aside id="decision" aria-label="Decision" tabIndex={-1} className={styles.decision}>
        {decision}
      </aside>
    </div>
  </>;
}
