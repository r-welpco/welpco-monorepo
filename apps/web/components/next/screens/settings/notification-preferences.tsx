"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Callout, ErrorState, ListSection, ListSkeleton, Switch } from "@/components/next/ui";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/lib/hooks/use-notifications";

/** Categories shown, in the same order as the mobile app's notification settings. */
const CATEGORIES = ["booking", "message", "payment", "review", "dispute", "job"] as const;
type Category = (typeof CATEGORIES)[number];

/**
 * Categories that can deliver a text message today. Must stay equal to
 * `SMS_CAPABLE_CATEGORIES` in `components/features/settings/sms-notification-settings.tsx`
 * (the classic panel): the others have no SMS template or emitter, so a switch
 * for them would do nothing.
 */
const SMS_CATEGORIES: readonly Category[] = ["booking", "payment", "dispute", "job"];

type Channel = "emailEnabled" | "smsEnabled";
type SaveStatus = "idle" | "saved" | "failed";

const switchKey = (category: Category, channel: Channel) => `${category}:${channel}`;

/**
 * v2 Settings → Notifications: one list of categories with an Email and a
 * Text switch each. A switch saves on its own as soon as it is flipped.
 */
export function NotificationPreferences() {
  const t = useTranslations("next.settings.notifications");
  const tCommon = useTranslations("next.shell.common");
  const prefs = useNotificationPreferences();
  const { mutateAsync } = useUpdateNotificationPreferences();
  // Switches being saved: shown at the new value until the server answers,
  // then dropped (the answer is in the query cache, or the old value is back).
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<SaveStatus>("idle");

  const stored = (category: Category, channel: Channel): boolean =>
    prefs.data?.find((row) => row.category === category)?.[channel] ?? true;

  const toggle = async (category: Category, channel: Channel, next: boolean) => {
    const key = switchKey(category, channel);
    // One save per switch at a time. The switch is not disabled meanwhile,
    // because a disabled control would drop keyboard focus.
    if (key in pending) return;
    setStatus("idle");
    setPending((prev) => ({ ...prev, [key]: next }));
    try {
      // Only the switch that changed is sent; the BFF keeps every other value.
      await mutateAsync([{ category, [channel]: next }]);
      setStatus("saved");
    } catch {
      setStatus("failed");
    } finally {
      setPending((prev) => {
        const rest = { ...prev };
        delete rest[key];
        return rest;
      });
    }
  };

  const channelSwitch = (category: Category, channel: Channel, channelLabel: string) => {
    const key = switchKey(category, channel);
    return (
      <span className="nx-settings-notif-switch">
        <span className="nx-small" aria-hidden>
          {channelLabel}
        </span>
        <Switch
          checked={pending[key] ?? stored(category, channel)}
          onChange={(next) => void toggle(category, channel, next)}
          label={t("switchAria", { category: t(`category.${category}`), channel: channelLabel })}
        />
      </span>
    );
  };

  return (
    <div className="nx-col nx-gap-4">
      <ListSection title={t("title")}>
        <p className="nx-muted nx-settings-notif-intro">{t("intro")}</p>
        {prefs.isPending ? (
          <ListSkeleton rows={4} label={t("loading")} />
        ) : prefs.isError ? (
          <div className="nx-settings-notif-pad">
            <ErrorState
              message={t("loadError")}
              retryLabel={tCommon("retry")}
              onRetry={() => void prefs.refetch()}
            />
          </div>
        ) : (
          <ul className="nx-settings-notif-list">
            {CATEGORIES.map((category) => (
              <li key={category} className="nx-list-row">
                <span className="nx-list-row-text">
                  <span className="nx-list-row-title">{t(`category.${category}`)}</span>
                  <span className="nx-muted">{t(`categoryHint.${category}`)}</span>
                </span>
                <span className="nx-settings-notif-switches">
                  {channelSwitch(category, "emailEnabled", t("email"))}
                  {SMS_CATEGORIES.includes(category) ? (
                    channelSwitch(category, "smsEnabled", t("sms"))
                  ) : (
                    <span className="nx-settings-notif-switch" aria-hidden />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ListSection>

      <div role="status" className="nx-small nx-settings-notif-status">
        {status === "saved" ? t("saved") : null}
      </div>
      {status === "failed" ? (
        <Callout tone="red" role="alert">
          {t("saveFailed")}
        </Callout>
      ) : null}

      <div className="nx-col nx-gap-2">
        <p className="nx-small nx-settings-notif-note">{t("emailNote")}</p>
        <p className="nx-small nx-settings-notif-note">{t("smsNote")}</p>
        <p className="nx-small nx-settings-notif-note">{t("alwaysSent")}</p>
      </div>
    </div>
  );
}
