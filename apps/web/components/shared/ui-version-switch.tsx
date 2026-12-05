"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Sparkles } from "lucide-react";
import { Button } from "@welpco/ui/button";
import { Card } from "@welpco/ui/card";
import { Flex } from "@welpco/ui/flex";
import { Heading } from "@welpco/ui/heading";
import { Text } from "@welpco/ui/text";
import {
  getUiVersionMode,
  readUiVersionFromDocument,
  switchUiVersion,
  type UiVersion,
} from "@/lib/ui-version";

const subscribeNever = () => () => {};

/**
 * Lets a signed-in user move between the classic dashboard and the redesigned
 * one. Renders nothing when the redesign is turned off for this deployment.
 */
export function UiVersionSwitch() {
  const t = useTranslations("dashboard.settings.uiSwitch");
  // Cookie is only readable in the browser; null on the server render.
  const current = useSyncExternalStore<UiVersion | null>(
    subscribeNever,
    readUiVersionFromDocument,
    () => null,
  );
  const [pending, setPending] = useState(false);

  if (getUiVersionMode() === "off" || current === null) return null;

  const usingNext = current === "next";

  return (
    <Card size="3" variant="surface" data-testid="ui-version-switch">
      <Flex direction="column" gap="3">
        <Flex align="center" gap="2">
          <Sparkles size={18} aria-hidden="true" />
          <Heading as="h2" size="5" mb="0" trim="start">
            {t("title")}
          </Heading>
        </Flex>
        <Text size="2" color="gray" highContrast>
          {usingNext ? t("descriptionOn") : t("descriptionOff")}
        </Text>
        <Flex justify="end" mt="2">
          <Button
            size="2"
            variant="soft"
            disabled={pending}
            onClick={() => {
              setPending(true);
              switchUiVersion(usingNext ? "classic" : "next");
            }}
          >
            {usingNext ? t("turnOff") : t("turnOn")}
          </Button>
        </Flex>
      </Flex>
    </Card>
  );
}
