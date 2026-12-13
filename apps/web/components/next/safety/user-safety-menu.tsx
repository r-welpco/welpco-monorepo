"use client";

import { useState } from "react";
import { Ban, Flag, MoreHorizontal, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  USER_REPORT_REASONS,
  type UserReportReason,
} from "@welpco/api-client/services/user-safety-service";

import { useBlockUser, useIsBlockedByMe, useReportUser, useUnblockUser } from "@/components/next/lib/safety";
import { Btn, Callout, Field, NativeSelect, SwitchRow, Textarea } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { Menu, MenuItem } from "@/components/next/ui/menu";
import { useAuthStore } from "@/stores/authStore";

const DETAILS_MAX = 2000;

/**
 * The "…" menu next to another person's name: report them to Welpco, block
 * them, or undo a block. `bookingId` ties a report to the booking it is about.
 */
export function UserSafetyMenu({
  userId,
  name,
  bookingId,
}: {
  userId: string;
  name: string;
  bookingId?: string;
}) {
  const t = useTranslations("next.safety");
  const blockedByMe = useIsBlockedByMe(userId);
  const unblock = useUnblockUser();
  const [dialog, setDialog] = useState<"report" | "block" | null>(null);
  const viewerId = useAuthStore((state) => state.user?.id);

  // Nothing to offer about your own account, or to a visitor who is signed out.
  if (!viewerId || viewerId === userId) return null;

  return (
    <>
      <Menu
        align="end"
        trigger={
          <Btn variant="secondary" size="sm" aria-label={t("menuAria", { name })}>
            <MoreHorizontal size={16} aria-hidden />
          </Btn>
        }
      >
        <MenuItem icon={<Flag size={16} />} onSelect={() => setDialog("report")}>
          {t("report")}
        </MenuItem>
        {blockedByMe ? (
          <MenuItem icon={<Undo2 size={16} />} disabled={unblock.isPending} onSelect={() => unblock.mutate(userId)}>
            {t("unblock")}
          </MenuItem>
        ) : (
          <MenuItem icon={<Ban size={16} />} tone="danger" onSelect={() => setDialog("block")}>
            {t("block")}
          </MenuItem>
        )}
      </Menu>

      {dialog === "report" ? (
        <ReportUserDialog
          userId={userId}
          name={name}
          bookingId={bookingId}
          offerBlock={!blockedByMe}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "block" ? <BlockUserDialog userId={userId} name={name} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function BlockUserDialog({ userId, name, onClose }: { userId: string; name: string; onClose: () => void }) {
  const t = useTranslations("next.safety");
  const block = useBlockUser();

  async function confirm() {
    try {
      await block.mutateAsync(userId);
      onClose();
    } catch {
      // The callout below says it failed; the dialog stays open to retry.
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t("blockTitle", { name })}
      description={t("blockLead", { name })}
      size="sm"
      busy={block.isPending}
      footer={
        <>
          <Btn variant="secondary" disabled={block.isPending} onClick={onClose}>
            {t("cancel")}
          </Btn>
          <Btn variant="danger-solid" loading={block.isPending} onClick={() => void confirm()}>
            {t("block")}
          </Btn>
        </>
      }
    >
      {block.isError ? (
        <Callout tone="red" role="alert">
          {t("failed")}
        </Callout>
      ) : null}
      <Callout tone="cream">{t("blockBookingNote")}</Callout>
    </Dialog>
  );
}

function ReportUserDialog({
  userId,
  name,
  bookingId,
  offerBlock,
  onClose,
}: {
  userId: string;
  name: string;
  bookingId?: string;
  /** Hidden when the person is already blocked. */
  offerBlock: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("next.safety");
  const report = useReportUser();
  const [reason, setReason] = useState<UserReportReason>("harassment");
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(offerBlock);
  const sent = report.data;

  async function submit() {
    try {
      await report.mutateAsync({ userId, input: { reason, details, bookingId, alsoBlock: offerBlock && alsoBlock } });
    } catch {
      // The callout below says it failed; the form keeps what was typed.
    }
  }

  if (sent) {
    return (
      <Dialog
        open
        onOpenChange={(open) => (open ? undefined : onClose())}
        title={t("reportSentTitle")}
        description={sent.blocked ? t("reportSentBlocked", { name }) : t("reportSent")}
        size="sm"
        footer={<Btn onClick={onClose}>{t("close")}</Btn>}
      />
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t("reportTitle", { name })}
      description={t("reportLead", { name })}
      size="md"
      busy={report.isPending}
      footer={
        <>
          <Btn variant="secondary" disabled={report.isPending} onClick={onClose}>
            {t("cancel")}
          </Btn>
          <Btn loading={report.isPending} onClick={() => void submit()}>
            {t("reportSubmit")}
          </Btn>
        </>
      }
    >
      {report.isError ? (
        <Callout tone="red" role="alert">
          {t("failed")}
        </Callout>
      ) : null}
      <Field label={t("reasonLabel")}>
        {(ids) => (
          <NativeSelect
            id={ids.id}
            value={reason}
            onChange={(event) => setReason(event.target.value as UserReportReason)}
          >
            {USER_REPORT_REASONS.map((value) => (
              <option key={value} value={value}>
                {t(`reasons.${value}`)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label={t("detailsLabel")}>
        {(ids) => (
          <Textarea
            id={ids.id}
            rows={4}
            maxLength={DETAILS_MAX}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            placeholder={t("detailsPlaceholder")}
          />
        )}
      </Field>
      {offerBlock ? (
        <SwitchRow
          title={t("alsoBlock", { name })}
          detail={t("alsoBlockDetail")}
          checked={alsoBlock}
          onChange={setAlsoBlock}
        />
      ) : null}
    </Dialog>
  );
}
