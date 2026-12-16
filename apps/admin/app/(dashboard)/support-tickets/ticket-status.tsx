import { Badge } from "@welpco/ui";
import { statuses } from "@/lib/services/admin-support-tickets-service";

const colors = { open: "amber", in_progress: "blue", resolved: "green", closed: "gray" } as const;

export function TicketStatus({ status }: { status: keyof typeof statuses }) {
  return <Badge highContrast color={colors[status] ?? "gray"}>{statuses[status] ?? status}</Badge>;
}
