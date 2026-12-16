import styles from "./timeline.module.css";
import { Text } from "@welpco/ui";
import { AdminDateTime } from "@/components/admin-date-time";

export type AdminTimelineTone = "default" | "danger" | "success";

export interface AdminTimelineEvent {
  id: string;
  label: string;
  timestamp: string | null;
  tone?: AdminTimelineTone;
}


export function AdminTimeline({ events }: { events: AdminTimelineEvent[] }) {
  if (!events.length) return <Text size="2" color="gray">No lifecycle events recorded yet.</Text>;
  return (
    <ol className={styles.timeline}>
      {events.map(event => (
        <li key={event.id} data-tone={event.tone}>
          <strong>{event.label}</strong>
          <span><AdminDateTime value={event.timestamp} /></span>
        </li>
      ))}
    </ol>
  );
}
