"use client";

import { ShieldOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { useBlockedUsers, useUnblockUser } from "@/components/next/lib/safety";
import { Btn, Callout, ListRow, ListSection, Skeleton } from "@/components/next/ui";
import { Panel } from "@/components/next/ui/panel";

/** Settings → Account: the people this user has blocked, each with Unblock. */
export function BlockedPeoplePanel() {
  const t = useTranslations("next.safety");
  const locale = useLocale();
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <Panel Icon={ShieldOff} title={t("panelTitle")} lead={t("panelLead")}>
      {blocked.isPending ? <Skeleton height={56} /> : null}
      {blocked.isError ? (
        <Callout tone="red" role="alert">
          {t("panelError")}
        </Callout>
      ) : null}
      {unblock.isError ? (
        <Callout tone="red" role="alert">
          {t("failed")}
        </Callout>
      ) : null}
      {blocked.data && blocked.data.length === 0 ? <p className="nx-muted">{t("panelEmpty")}</p> : null}
      {blocked.data && blocked.data.length > 0 ? (
        <ListSection>
          {blocked.data.map((person) => (
            <ListRow
              key={person.userId}
              title={person.name || t("unnamed")}
              detail={t("blockedOn", { date: dateFormat.format(new Date(person.blockedAt)) })}
              right={
                <Btn
                  variant="secondary"
                  size="sm"
                  loading={unblock.isPending && unblock.variables === person.userId}
                  onClick={() => unblock.mutate(person.userId)}
                >
                  {t("unblock")}
                </Btn>
              }
            />
          ))}
        </ListSection>
      ) : null}
    </Panel>
  );
}
