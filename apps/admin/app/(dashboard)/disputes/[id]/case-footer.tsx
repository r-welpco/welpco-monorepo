import { ArrowLeft, ArrowRight } from "lucide-react";
import { QueueBackLink, QueueNextLink } from "@/components/queue-navigation";
import styles from "../disputes.module.css";

export function CaseFooter() {
  return (
    <nav aria-label="Case navigation" className={styles.caseFooter}>
      <QueueBackLink href="/disputes"><ArrowLeft size={16} /> Back to queue</QueueBackLink>
      <QueueNextLink list="/disputes">Next case <ArrowRight size={16} /></QueueNextLink>
    </nav>
  );
}
