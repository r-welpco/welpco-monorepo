"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronRight, CircleHelp, MessageCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  BackLink, Btn, Callout, Card, Field, Input, ListRow, ListSection, NativeSelect,
  Page, PageHeader, Skeleton, Textarea,
} from "@/components/next/ui";
import { useCreateSupportTicket, useSupportTickets } from "@/lib/hooks/use-disputes";

const topics = ["account", "billing", "other"] as const;

export default function SupportScreen({ ticketId }: { ticketId: string | null }) {
  const t = useTranslations("dashboard.customerSupport");
  const locale = useLocale();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const [page, setPage] = useState(1);
  const list = useSupportTickets({ page, limit: 10, highlight: ticketId ?? undefined });
  const create = useCreateSupportTicket();
  const [composing, setComposing] = useState(false);
  const [topic, setTopic] = useState<typeof topics[number]>("account");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [invalid, setInvalid] = useState(false);
  const summary = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = create.data?.id ?? ticketId;
  const tickets = list.data?.data ?? [];

  function close() {
    setComposing(false);
    setInvalid(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function send() {
    if (create.isPending) return;
    if (subject.trim().length < 5) {
      setInvalid(true);
      summary.current?.focus();
      return;
    }
    create.mutate({ category: topic, subject: subject.trim(), description: details.trim() || undefined }, {
      onSuccess: () => {
        setPage(1);
        setSubject("");
        setDetails("");
        setTopic("account");
        close();
      },
    });
  }

  return (
    <Page maxWidth={860}>
      <BackLink href="/dashboard/settings">{t("settings")}</BackLink>
      <PageHeader title={t("title")} />
      <div className="nx-support-links">
        <ListSection>
          <ListRow href="/dashboard/bookings" title={t("booking")} detail={t("bookingHint")}
            leading={<CalendarDays />} right={<ChevronRight />} />
          <ListRow href={locale === "fr" ? "/fr/faq" : "/faq"} title={t("faq")}
            leading={<CircleHelp />} right={<ChevronRight />} />
        </ListSection>
      </div>
      {composing ? (
        <Card>
          <form className="nx-col nx-gap-4" onSubmit={event => { event.preventDefault(); send(); }}>
            <h2 className="nx-h2">{t("new")}</h2>
            <Field label={t("topic")}>
              {({ id }) => <NativeSelect disabled={create.isPending} id={id} value={topic}
                onChange={e => setTopic(topics[e.currentTarget.selectedIndex])}>
                {topics.map(key => <option key={key} value={key}>{t(key)}</option>)}
              </NativeSelect>}
            </Field>
            <Field label={t("subject")} error={invalid ? t("invalid") : undefined}>
              {({ id, describedBy }) => <Input readOnly={create.isPending} ref={summary} id={id} maxLength={255} aria-required
                aria-invalid={invalid} aria-describedby={describedBy} value={subject}
                onChange={e => { setSubject(e.target.value); setInvalid(false); }} />}
            </Field>
            <Field label={t("details")} hint={t("safe")}>
              {({ id, describedBy }) => <Textarea readOnly={create.isPending} id={id} aria-describedby={describedBy} maxLength={5000}
                value={details} onChange={e => setDetails(e.target.value)} />}
            </Field>
            {create.isError && <Callout role="alert" tone="red">{t("failed")}</Callout>}
            <div className="nx-row nx-gap-2">
              <Btn type="submit" loading={create.isPending}>{t("send")}</Btn>
              <Btn variant="secondary" disabled={create.isPending} onClick={close}>{t("cancel")}</Btn>
            </div>
          </form>
        </Card>
      ) : (
        <Btn ref={trigger} onClick={() => { create.reset(); setComposing(true); requestAnimationFrame(() => summary.current?.focus()); }}>
          <MessageCircle size={18} />{t("new")}
        </Btn>
      )}
      {create.isSuccess && <Callout role="status" tone="green">{t("sent")}</Callout>}
      <h2 className="nx-h2">{t("history")}</h2>
      {list.isLoading ? <Skeleton height={90} /> : list.isError ? (
        <Callout tone="amber" action={<Btn onClick={() => void list.refetch()}>{t("retry")}</Btn>}>{t("loadError")}</Callout>
      ) : !tickets.length ? <p className="nx-muted">{t("empty")}</p> : null}
      {tickets.map(ticket => {
        const status = ticket.status;
        const replies = ticket.replies ?? [];
        return (
          <details className="nx-account-panel" key={ticket.id} open={ticket.id === selected}>
            <summary>
              {ticket.subject}
              <span className="nx-small">
                {status === "closed" || status === "resolved" || status === "in_progress" ? t(status) : t("open")}
                {" · "}{date.format(new Date(ticket.createdAt))}
              </span>
            </summary>
            {ticket.description && <p>{ticket.description}</p>}
            {!replies.length && <p className="nx-muted">{t("noReplies")}</p>}
            {replies.map((reply, i) => (
              <div key={i} className="nx-support-reply">
                <strong>{t("reply")}</strong> · {date.format(new Date(reply.createdAt))}
                <p>{reply.body}</p>
              </div>
            ))}
          </details>
        );
      })}
      <div className="nx-row nx-gap-2">
        {page > 1 && <Btn variant="secondary" onClick={() => setPage(page - 1)}>{t("newer")}</Btn>}
        {page < (list.data?.totalPages ?? 1) && <Btn variant="secondary" onClick={() => setPage(page + 1)}>{t("older")}</Btn>}
      </div>
    </Page>
  );
}
