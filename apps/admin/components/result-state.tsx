import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./result-state.module.css";

type ResultStateProps = {
  title: string;
  children?: ReactNode;
  embedded?: boolean;
} & ({ error: true; icon?: never } | { error?: false; icon: ReactNode });

export function ResultState({ title, children, embedded, error, icon }: ResultStateProps) {
  return (
    <div className={styles.state} data-embedded={embedded} role={error ? "alert" : undefined}>
      <span aria-hidden>{error ? <CircleAlert /> : icon}</span>
      <strong>{title}</strong>
      {children}
    </div>
  );
}
