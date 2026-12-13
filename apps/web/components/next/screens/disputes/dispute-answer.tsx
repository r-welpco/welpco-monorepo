"use client";

import { useId, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { useTranslations } from "next-intl";
import { Btn, Callout, Section, Textarea } from "@/components/next/ui";
import { EvidencePicker, type EvidenceRow } from "@/components/next/screens/booking-detail/report-dialog";
import { useRespondToDispute } from "@/lib/hooks/use-disputes";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useWelperBookingDetailLabels } from "@/lib/i18n/use-dashboard-labels";
import { uploadDisputeEvidence } from "@/lib/services/dispute-evidence-upload-service";
import {
  canRespondToDispute,
  DISPUTE_RESPONSE_MAX,
  DISPUTE_RESPONSE_MIN,
  isDisputeAnswerClosedError,
  type DisputeItem,
} from "@/lib/services/dispute-service";
import { DisputeEvidence } from "./dispute-evidence";
// The attachment picker's styles live with the report dialog.
import "@/components/next/screens/booking-detail/booking-detail.css";

/**
 * The other person's side of a report: a form while they can still answer,
 * then the answer itself, which the reporter sees too.
 */
export function DisputeAnswer({
  dispute,
  userId,
  onClosed,
}: {
  dispute: DisputeItem;
  userId: string | undefined;
  /** The backend said the report can no longer be answered: reload it. */
  onClosed: () => void;
}) {
  const t = useTranslations("next.disputes.answer");
  const dateLocale = useDateFnsLocale();
  const isFiler = !!userId && dispute.filerId === userId;

  if (dispute.response) {
    const attached = dispute.response.evidence ?? [];
    return (
      <Section title={isFiler ? t("theirAnswerTitle") : t("yourAnswerTitle")}>
        <p className="nx-disputes-body">{dispute.response.message}</p>
        <p className="nx-disputes-note">
          {t("answeredOn", { date: format(new Date(dispute.response.respondedAt), "PP", { locale: dateLocale }) })}
        </p>
        {attached.length > 0 ? <DisputeEvidence evidence={attached} /> : null}
      </Section>
    );
  }
  if (canRespondToDispute(dispute, userId)) {
    return <AnswerForm disputeId={dispute.id} onClosed={onClosed} />;
  }
  if (isFiler && dispute.status === "open") {
    return (
      <Section title={t("theirAnswerTitle")}>
        <p className="nx-disputes-note">{t("notAnsweredYet")}</p>
      </Section>
    );
  }
  return null;
}

function AnswerForm({ disputeId, onClosed }: { disputeId: string; onClosed: () => void }) {
  const t = useTranslations("next.disputes.answer");
  const evidenceLabels = useWelperBookingDetailLabels().disputeForm.evidence;
  const mutation = useRespondToDispute(disputeId);
  const messageId = useId();
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tooShort = message.trim().length < DISPUTE_RESPONSE_MIN;
  const uploading = rows.some((row) => row.status === "uploading");
  const pending = mutation.isPending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (tooShort || uploading || pending) return;
    setError(null);
    try {
      await mutation.mutateAsync({
        message,
        evidence: rows.flatMap((row) =>
          row.status === "uploaded" && row.key ? [{ type: "file" as const, key: row.key }] : [],
        ),
      });
    } catch (err) {
      if (isDisputeAnswerClosedError(err)) {
        setError(t("closed"));
        onClosed();
      } else {
        setError(t("sendFailed"));
      }
    }
  }

  return (
    <Section title={t("yourSideTitle")}>
      <p className="nx-disputes-note">{t("yourSideHint")}</p>
      <form className="nx-disputes-answer-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="nx-field-col">
          <label htmlFor={messageId} className="nx-label">
            {t("messageLabel")}
          </label>
          <Textarea
            id={messageId}
            rows={6}
            value={message}
            maxLength={DISPUTE_RESPONSE_MAX}
            placeholder={t("messagePlaceholder")}
            disabled={pending}
            aria-invalid={tried && tooShort ? true : undefined}
            onChange={(event) => setMessage(event.target.value)}
          />
          {tried && tooShort ? (
            <span className="nx-error" role="alert">
              {t("tooShort", { min: DISPUTE_RESPONSE_MIN })}
            </span>
          ) : null}
        </div>
        <EvidencePicker
          rows={rows}
          setRows={setRows}
          upload={uploadDisputeEvidence}
          labels={{
            ...evidenceLabels,
            description: (maxFiles, maxSizeMb) => t("attachmentsHint", { maxFiles, maxSizeMb }),
          }}
          disabled={pending}
        />
        {error ? (
          <Callout tone="red" role="alert">
            {error}
          </Callout>
        ) : null}
        <div>
          <Btn type="submit" disabled={pending || uploading}>
            {pending ? t("sending") : t("send")}
          </Btn>
        </div>
      </form>
    </Section>
  );
}
