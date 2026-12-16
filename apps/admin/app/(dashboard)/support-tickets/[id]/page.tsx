import { auth } from "@/auth";
import { notFound } from "next/navigation";
import { ApiClientError } from "@/lib/api/client";
import { getAdminSupportTicket } from "@/lib/services/admin-support-tickets-service";
import { LoadFailure } from "@/components/collection";
import { QueueBackLink } from "@/components/queue-navigation";
import { SupportTicketForm } from "./ticket-form";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: "Ticket #" + (await params).id.slice(0, 8) };
}

export default async function SupportTicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, session] = await Promise.allSettled([getAdminSupportTicket(id), auth()]);
  if (result.status === "rejected") {
    const error = result.reason;
    if (error instanceof ApiClientError && [400, 404].includes(error.statusCode ?? 0)) notFound();
    return <>
      <QueueBackLink href="/support-tickets">← Support tickets</QueueBackLink>
      <h1>Support ticket</h1>
      <LoadFailure label="this ticket" retry={"/support-tickets/" + encodeURIComponent(id)} error={error} />
    </>;
  }
  return <SupportTicketForm key={id} initial={result.value} viewer={session.status === "fulfilled" ? session.value?.user?.id : undefined} />;
}
