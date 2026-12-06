"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

import { Btn } from "@/components/next/ui";
import {
  getUiVersionMode,
  readUiVersionFromDocument,
  switchUiVersion,
  type UiVersion,
} from "@/lib/ui-version";

const subscribeNever = () => () => {};

/**
 * The way back to the previous design. Renders nothing when the deployment
 * doesn't offer a choice.
 */
export function DesignSwitch() {
  const t = useTranslations("dashboard.settings.uiSwitch");
  // The cookie is only readable in the browser; null on the server render.
  const current = useSyncExternalStore<UiVersion | null>(
    subscribeNever,
    readUiVersionFromDocument,
    () => null,
  );
  const [pending, setPending] = useState(false);

  if (getUiVersionMode() === "off" || current === null) return null;
  const usingNext = current === "next";

  return (
    <section className="nx-card nx-card-pad nx-settings-switch-card" data-testid="ui-version-switch">
      <div className="nx-settings-switch-text">
        <h2 className="nx-h2">{t("title")}</h2>
        <span className="nx-muted">{usingNext ? t("descriptionOn") : t("descriptionOff")}</span>
      </div>
      <Btn
        variant="secondary"
        loading={pending}
        onClick={() => {
          setPending(true);
          switchUiVersion(usingNext ? "classic" : "next");
        }}
      >
        {usingNext ? t("turnOff") : t("turnOn")}
      </Btn>
    </section>
  );
}
